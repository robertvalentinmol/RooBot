"""Ejercicios de posición con interfaz gráfica (estilo Showdown), en tu navegador.

    python -m vgclab.app                      # abre http://127.0.0.1:8765
    python -m vgclab.app --puerto 8765 --workers 2

Sólo escucha en tu PC (127.0.0.1). Los sprites se cargan del servidor público de Showdown,
igual que hace la web de Showdown, así que necesitas conexión a internet para verlos.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import json
import os
import socket
import urllib.request
import urllib.error
import random
import re
import threading
import time
import zlib
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, quote, urlparse

from .engine_client import EnginePool
from .explicar import explain_endgame, duel_matrix, explain_selection, selection_weaknesses, agujeros, riesgo as riesgo_tp, explicar_riesgo, explicar_riesgo_detalle, lineas_riesgo, explain_position, explain_preview, explain_best, classify, CATEGORIAS, _k, resumen_posicion
from .rutas import ROOT
from .regulacion import REG, carpetas_de_otras
from .nombres import Nombres, guardar_meta, nombre_por_pokemon
from . import revision as revisar
from . import veredicto as V
from .veredicto import LOSS_ERROR
from . import sprites
from . import logros
from .mantenimiento import Mantenimiento
from .pesos_meta import fecha_mas_nueva, peso_equipo
from . import consejos

WEB = ROOT / "web"
APP_VERSION = "75"


def toid(s: str) -> str:
    """Como el toID de Showdown: minúsculas y sólo letras y números."""
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


# análisis a 2 turnos: respuestas por bando en el turno siguiente, semillas y mezcla con la valoración de 1 turno
# umbrales de pérdida (escala −1…+1) para llamar «error» a una jugada: validados viendo si la posición empeora después
# Veredicto prudente (v33): jugadas «de plan» (proteger, cambiar, estado, control de velocidad) frente a atacar.
PLAN_DMG = {"icywind", "electroweb", "bulldoze", "rocktomb", "mudshot", "snarl", "strugglebug", "nuzzle"}


def reg_de(item: Dict[str, Any]) -> Optional[str]:
    """Regulación de un error o pregunta guardados. Los antiguos no la llevan: se deduce de la carpeta de los
    equipos (teams/<reg>/…). Si no se puede saber, None (y se ofrece en cualquier regulación)."""
    if item.get("reg"):
        return item["reg"]
    for k in ("rival_file", "my_team"):
        m = re.match(r"teams/([^/]+)/", str(item.get(k) or "").replace("\\", "/"))
        if m:
            return m.group(1)
    return None


class Repaso:
    """Errores guardados para repasar con repetición espaciada: 1, 3, 7 y 21 días.
    Si lo aciertas sube de nivel; si fallas, vuelve a mañana. Tras acertarlo 4 veces se da por dominado."""
    INTERVALOS = [1, 3, 7, 21]

    def __init__(self, path: Path, reg: Optional[str] = None):
        self.path = path
        self.reg = reg if reg is not None else REG.id
        self.lock = threading.Lock()
        try:
            self.items: List[Dict[str, Any]] = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            self.items = []

    def _mios(self) -> List[Dict[str, Any]]:
        """Sólo los errores de la regulación activa (los de otras se guardan, pero no salen)."""
        return [i for i in self.items if reg_de(i) in (None, self.reg)]

    def _contar(self, k: str) -> None:
        """Contadores para los logros (los errores dominados se borran de la lista, así que se cuentan aparte).
        Van en «dispositivos» porque antes se sumaban los del PC y la Thor; ahora sólo se apunta en el PC."""
        f = self.path.with_name("repaso_contador.json")
        try:
            c = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            c = {}
        if "dispositivos" not in c:
            c = {"dispositivos": {"pc": c} if c else {}}
        mio = c["dispositivos"].setdefault("pc", {})
        mio[k] = mio.get(k, 0) + 1
        f.write_text(json.dumps(c), encoding="utf-8")

    def contadores(self) -> Dict[str, int]:
        try:
            c = json.loads(self.path.with_name("repaso_contador.json").read_text(encoding="utf-8"))
        except Exception:
            return {}
        if "dispositivos" not in c:
            return c
        tot: Dict[str, int] = {}
        for d in c["dispositivos"].values():
            for k, v in d.items():
                tot[k] = tot.get(k, 0) + v
        return tot

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.items, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def add(self, item: Dict[str, Any]) -> str:
        with self.lock:
            now = time.time()
            item.update({"id": uuid.uuid4().hex[:10], "reg": self.reg, "creado": time.strftime("%Y-%m-%d %H:%M"), "nivel": 0,
                         "repasos": 0, "due": now + 86400 * self.INTERVALOS[0], "historial": []})
            self.items.append(item)
            if len(self.items) > 400:          # tope: se olvidan los más antiguos
                self.items = self.items[-400:]
            self._save()
            return item["id"]

    def quitar(self, rid: str) -> bool:
        """v64: lo quita de «Repasar errores» (en «Mis dudas» te diste la razón: no era un error)."""
        with self.lock:
            item = next((i for i in self.items if i["id"] == rid), None)
            if not item:
                return False
            self.items.remove(item)
            self._save()
            return True

    def stats(self) -> Dict[str, int]:
        now = time.time()
        mios = self._mios()
        return {"pendientes": sum(1 for i in mios if i["due"] <= now), "total": len(mios)}

    def next(self) -> Optional[Dict[str, Any]]:
        with self.lock:
            mios = self._mios()
            if not mios:
                return None
            now = time.time()
            due = sorted((i for i in mios if i["due"] <= now), key=lambda i: i["due"])
            item = due[0] if due else min(mios, key=lambda i: i["due"])
            item["_adelantado"] = not due
            return item

    def update(self, rid: str, ok: bool, eleccion: str, loss: float) -> Dict[str, Any]:
        with self.lock:
            item = next((i for i in self.items if i["id"] == rid), None)
            if not item:
                return {}
            antes = {"eleccion": item["eleccion"], "perdida": item["perdida"], "fecha": item["creado"]}
            item["repasos"] = item.get("repasos", 0) + 1
            self._contar("repasos")
            if ok:
                self._contar("repasos_ok")
            item["historial"].append({"fecha": time.strftime("%Y-%m-%d %H:%M"), "eleccion": eleccion,
                                      "perdida": round(loss, 3), "ok": ok})
            if ok:
                item["nivel"] += 1
                if item["nivel"] >= len(self.INTERVALOS):
                    self._contar("dominados")
                    self.items.remove(item)
                    self._save()
                    return {"repaso": True, "ok": True, "dominado": True, "antes": antes}
            else:
                item["nivel"] = 0
            dias = self.INTERVALOS[item["nivel"]]
            item["due"] = time.time() + 86400 * dias
            self._save()
            return {"repaso": True, "ok": ok, "dominado": False, "proximo": dias, "antes": antes}


class Dudas:
    """v64: las posiciones cuyo veredicto no te convenció («No me convence»). Se vuelven a analizar más a fondo en
    «Revisar la app → Mis dudas» y tú decides quién tenía razón. Sirven para medir cualquier cambio de la lógica."""
    TOPE = 300

    def __init__(self, path: Path, reg: Optional[str] = None):
        self.path = path
        self.reg = reg if reg is not None else REG.id
        self.lock = threading.Lock()
        try:
            self.items: List[Dict[str, Any]] = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            self.items = []

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.items, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def mias(self) -> List[Dict[str, Any]]:
        return [i for i in self.items if reg_de(i) in (None, self.reg)]

    def add(self, item: Dict[str, Any]) -> Dict[str, Any]:
        with self.lock:
            item.update({"id": uuid.uuid4().hex[:10], "reg": self.reg, "creado": time.strftime("%Y-%m-%d %H:%M"),
                         "juicio": None})
            self.items.append(item)
            if len(self.items) > self.TOPE:      # se olvidan antes las ya juzgadas más antiguas
                juzg = [i for i in self.items if i.get("juicio")]
                for i in juzg[:len(self.items) - self.TOPE]:
                    self.items.remove(i)
                self.items = self.items[-self.TOPE:]
            self._save()
            return item

    def get(self, did: str) -> Optional[Dict[str, Any]]:
        return next((i for i in self.items if i["id"] == did), None)

    def pendientes(self) -> List[Dict[str, Any]]:
        return [i for i in self.mias() if not i.get("juicio")]

    def juzgar(self, did: str, juicio: str, nota: str, fondo: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        with self.lock:
            it = self.get(did)
            if not it:
                raise ValueError("Esa duda ya no está")
            it.update({"juicio": juicio, "juzgada": time.strftime("%Y-%m-%d %H:%M"), "nota_juicio": (nota or "")[:500]})
            if fondo:
                it["fondo"] = fondo
            self._save()
            return it

    def stats(self) -> Dict[str, Any]:
        m = self.mias()
        c = {k: sum(i.get("juicio") == k for i in m) for k in ("yo", "app", "ambas", "nose")}
        return {"total": len(m), "pendientes": sum(1 for i in m if not i.get("juicio")), "juicios": c}


class Quiz:
    """Entrenador de velocidades y daños: historial y repaso espaciado de las preguntas falladas."""
    INTERVALOS = [1, 3, 7]

    def __init__(self, logs: Path, reg: Optional[str] = None):
        self.csv = logs / "velocidades.csv"
        self.path = logs / "velocidades_repaso.json"
        self.reg = reg if reg is not None else REG.id
        self.lock = threading.Lock()
        try:
            self.review: List[Dict[str, Any]] = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            self.review = []

    def _save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.review, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def _mias(self) -> List[Dict[str, Any]]:
        return [r for r in self.review if r.get("reg") in (None, self.reg)]

    def due(self) -> Optional[Dict[str, Any]]:
        now = time.time()
        d = [r for r in self._mias() if r["due"] <= now]
        return min(d, key=lambda r: r["due"]) if d else None

    def record(self, q: Dict[str, Any], ok: bool, ms: int, timeout: bool, from_review: bool) -> Dict[str, Any]:
        with self.lock:
            with open(self.csv, "a", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                if f.tell() == 0:
                    w.writerow(["fecha", "tipo", "correcto", "ms", "agotado", "clave"])
                w.writerow([time.strftime("%Y-%m-%d %H:%M"), q["type"], int(ok), ms, int(timeout), q["key"]])
            item = next((r for r in self._mias() if r["q"]["key"] == q["key"]), None)
            info: Dict[str, Any] = {}
            if item:
                if ok:
                    item["nivel"] += 1
                    if item["nivel"] >= len(self.INTERVALOS):
                        self.review.remove(item)
                        info = {"dominada": True}
                    else:
                        item["due"] = time.time() + 86400 * self.INTERVALOS[item["nivel"]]
                        info = {"proximo": self.INTERVALOS[item["nivel"]]}
                else:
                    item["nivel"] = 0
                    item["due"] = time.time() + 86400
                    info = {"proximo": 1}
            elif not ok:
                self.review.append({"q": q, "reg": self.reg, "nivel": 0, "due": time.time() + 86400})
                info = {"guardada": True}
            self._save()
            return info

    def stats(self) -> Dict[str, Any]:
        if not self.csv.exists():
            return {"n": 0, "pendientes": sum(1 for r in self._mias() if r["due"] <= time.time())}
        rows = list(csv.DictReader(open(self.csv, encoding="utf-8")))
        last = rows[-60:]
        pct = lambda rs: round(100 * sum(int(r["correcto"]) for r in rs) / len(rs)) if rs else None
        streak = 0
        for r in reversed(rows):
            if r["correcto"] != "1":
                break
            streak += 1
        return {"n": len(rows), "acierto": pct(last), "velocidad": pct([r for r in last if r["tipo"] == "speed"]),
                "dano": pct([r for r in last if r["tipo"] == "damage"]), "orden": pct([r for r in last if r["tipo"] == "orden"]), "racha": streak,
                "pendientes": sum(1 for r in self._mias() if r["due"] <= time.time()), "guardadas": len(self._mias())}


def margen(ok: int, n: int) -> Optional[List[int]]:
    """Entre qué porcentajes está de verdad tu acierto (intervalo de Wilson al 95 %): con pocos casos es ancho."""
    if not n:
        return None
    z, p = 1.96, ok / n
    centro = (p + z * z / (2 * n)) / (1 + z * z / n)
    ancho = z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5) / (1 + z * z / n)
    return [max(0, round(100 * (centro - ancho))), min(100, round(100 * (centro + ancho)))]


class Debilidades:
    """Aciertos por categoría de decisión (proteger, foco, Mega...), de ejercicios, repasos y partidas.
    Una categoría sólo puede ser tu «punto débil» con MIN_N decisiones o más: con menos, casi todo es ruido."""
    MIN_N = 10

    def __init__(self, logs: Path):
        self.csv = logs / "categorias.csv"
        self.lock = threading.Lock()

    def record(self, origen: str, tipo: str, cats: List[Dict[str, Any]]) -> None:
        if not cats:
            return
        with self.lock, open(self.csv, "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if f.tell() == 0:
                w.writerow(["fecha", "origen", "tipo", "categoria", "acierto"])
            for c in cats:
                w.writerow([time.strftime("%Y-%m-%d %H:%M"), origen, tipo, c["cat"], int(bool(c["ok"]))])

    def stats(self, window: int = 400) -> Dict[str, Any]:
        rows = list(csv.DictReader(open(self.csv, encoding="utf-8")))[-window:] if self.csv.exists() else []
        out = []
        for cat, label in CATEGORIAS.items():
            rs = [r for r in rows if r["categoria"] == cat]
            n = len(rs)
            ok = sum(int(r["acierto"]) for r in rs)
            last = rs[-15:]
            out.append({"cat": cat, "label": label, "n": n, "pct": round(100 * ok / n) if n else None, "rango": margen(ok, n),
                        "errores": n - ok, "reciente": round(100 * sum(int(r["acierto"]) for r in last) / len(last)) if last else None})
        ranked = sorted((c for c in out if c["n"] >= self.MIN_N), key=lambda c: (c["pct"], -c["n"]))
        return {"categorias": out, "peor": ranked[0] if ranked else None, "total": len(rows), "minimo": self.MIN_N}


class Rating:
    """Rating tipo Elo por área (táctica y team preview). Cada ejercicio tiene una dificultad (de 1000 a
    2000 según cuánto se pierde con las jugadas tentadoras) y tu rating sube o baja según tus puntos."""

    AREAS = ("tactico", "preview")

    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()
        try:
            self.data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            self.data = {}
        for a in self.AREAS:
            self.data.setdefault(a, {"r": 1500.0, "n": 0, "hist": []})

    def update(self, area: str, difficulty: float, points: float, sin_bajar: bool = False) -> Dict[str, Any]:
        """sin_bajar (v65): «Correcta, pero arriesgada» puede subir el rating, pero no bajarlo."""
        with self.lock:
            d = self.data[area]
            expected = 1 / (1 + 10 ** ((difficulty - d["r"]) / 400))
            k = 40 if d["n"] < 30 else 24          # al principio se mueve más rápido
            delta = k * (points / 100 - expected)
            if sin_bajar:
                delta = max(0.0, delta)
            before = d["r"]
            d["r"] = round(d["r"] + delta, 1)
            d["n"] += 1
            d["hist"].append([time.strftime("%Y-%m-%d %H:%M"), d["r"], round(difficulty), round(points), before])
            d["hist"] = d["hist"][-2000:]
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.data, ensure_ascii=False), encoding="utf-8")
            tmp.replace(self.path)
            return {"area": area, "rating": round(d["r"]), "delta": round(delta, 1), "difficulty": round(difficulty),
                    "expected": round(100 * expected), "n": d["n"]}

    def summary(self) -> Dict[str, Any]:
        out = {}
        for a in self.AREAS:
            d = self.data[a]
            h = d["hist"]
            week = [x for x in h if x[0] >= time.strftime("%Y-%m-%d", time.localtime(time.time() - 7 * 86400))]
            start = (week[0][4] if len(week[0]) > 4 else week[0][1]) if week else d["r"]
            out[a] = {"r": round(d["r"]), "n": d["n"], "week": round(d["r"] - start)}
        out["general"] = self.general()
        return out

    def _serie_general(self) -> List[tuple]:
        """Rating único: la media de los de posiciones y team preview, pesada por cuántas decisiones lleva cada uno."""
        ev = sorted((x[0], a, x[1]) for a in self.AREAS for x in self.data[a]["hist"])
        r = {a: 1500.0 for a in self.AREAS}
        n = {a: 0 for a in self.AREAS}
        serie = []
        for t, a, val in ev:
            r[a], n[a] = val, n[a] + 1
            tot = sum(n.values())
            serie.append((t, sum(r[k] * n[k] for k in self.AREAS) / tot))
        return serie

    def general(self) -> Dict[str, Any]:
        serie = self._serie_general()
        if not serie:
            return {"r": 1500, "n": 0, "week": 0, "hist": []}
        hace7 = time.strftime("%Y-%m-%d", time.localtime(time.time() - 7 * 86400))
        antes = [v for t, v in serie if t < hace7]
        inicio = antes[-1] if antes else 1500.0
        return {"r": round(serie[-1][1]), "n": len(serie), "week": round(serie[-1][1] - inicio),
                "hist": [round(v) for _, v in serie[-20:]]}


def difficulty_from(q: List[float], prior: List[float], valid: List[int]) -> float:
    """Dificultad de una decisión: cuánto se pierde con la jugada que más tienta (la favorita de la
    heurística) y lo poco que perdonan las demás."""
    qs = sorted((q[i] for i in valid), reverse=True)
    if len(qs) < 2:
        return 1000.0
    best = qs[0]
    pt = max(valid, key=lambda i: prior[i])               # la jugada «obvia»
    trap = max(0.0, best - q[pt])
    med = qs[len(qs) // 2]
    spread = max(0.0, best - med)
    close = sum(1 for x in qs if best - x < 0.03)          # varias igual de buenas = más fácil
    x = 0.6 * min(1.0, trap / 0.35) + 0.4 * min(1.0, spread / 0.5) - 0.08 * max(0, close - 1)
    return 1000 + 1000 * max(0.0, min(1.0, x))


class App:
    K, SEEDS, N_WORLDS = 8, 16, 4      # jugadas candidatas por bando, semillas y mundos posibles por decisión

    def __init__(self, workers: int, rivals: List[str], logs: Path):
        self.nombres = Nombres()         # nombres legibles de los equipos
        self.mant = Mantenimiento(logs, al_acabar=self._tras_mantenimiento)     # v72: «Ajustes → Mantenimiento»
        self.pool = EnginePool(workers)
        self.lock = threading.Lock()          # el motor principal atiende una petición a la vez
        self.positions: Dict[str, Dict[str, Any]] = {}
        self.logs = logs
        self.logs.mkdir(parents=True, exist_ok=True)
        self.rival_dirs = rivals
        self.repaso = Repaso(self.logs / "repaso.json")
        self.dudas = Dudas(self.logs / "dudas.json")
        self.quiz = Quiz(self.logs)
        self.debil = Debilidades(self.logs)
        self._tp_lock = threading.Lock()
        self._meta_cache = None
        self.rating = Rating(self.logs / "rating.json")
        self.quiz_pending: Dict[str, Dict[str, Any]] = {}
        self._prep_lock = threading.Lock()   # la preparación «mientras piensas», de una posición en una
        self._siguiente: Dict[Any, Dict[str, Any]] = {}   # las próximas posiciones, ya generadas
        self._gen_lock = threading.Lock()                 # generar en segundo plano, de una en una
        self._quiz_listas: Dict[Any, Dict[str, Any]] = {}  # la próxima pregunta de velocidades, ya hecha
        self._pv_sig: Dict[Any, Dict[str, Any]] = {}       # el próximo team preview, calculado en segundo plano
        self._pv_activos = 0                                # team previews que estás esperando (los de fondo se apartan)
        self._fg = 0                                      # peticiones en primer plano (tú esperando)
        self._fg_cv = threading.Condition()

    # ------------------------------------------------------------------ v61: preparar para usar sin internet
    OFF_CARPETAS = (("ani", "gif"), ("ani-back", "gif"), ("gen5", "png"), ("gen5-back", "png"), ("dex", "png"), ("home", "png"))

    def _off_trabajos(self) -> List[tuple]:
        """Todas las imágenes que la app puede necesitar: las de los Pokémon de todos los equipos (tuyos y del meta),
        los tipos, las categorías, los fondos y las hojas de iconos."""
        teams = []
        for t in self.team_files():
            try:
                txt = (ROOT / t["path"]).read_text(encoding="utf-8")
                with self.lock:
                    teams.append(self.pool.main.call("import", text=txt))
            except Exception:
                continue
        with self.lock:
            ids = self.pool.main.call("sprite_ids", teams=teams)["ids"]
        jobs = [(c, f"{i}.{e}") for i in ids for c, e in self.OFF_CARPETAS]
        jobs += [("types", f"{t}.png") for t in sprites.TYPE_NAMES] + [("categories", f"{c}.png") for c in ("Physical", "Special", "Status")]
        jobs += [("fondos", f) for f in sprites.FONDOS] + [("misc", "itemicons-sheet.png"), ("misc", "pokemonicons-sheet.png")]
        return jobs

    def offline_estado(self) -> Dict[str, Any]:
        st = dict(getattr(self, "_off", None) or {})
        if not st.get("activo"):
            # cuánto falta (se calcula una vez cada pocos minutos: hay que leer todos los equipos)
            c = getattr(self, "_off_cuenta", None)
            if not c or time.time() - c[0] > 300:
                try:
                    jobs = self._off_trabajos()
                    falta = sum(1 for d, n in jobs if not (sprites.DIR / d / n).is_file() and f"{d}/{n}" not in sprites._missing)
                    self._off_cuenta = c = (time.time(), len(jobs), falta)
                except Exception:
                    c = (time.time(), 0, None)
            st.update({"total": c[1], "faltan": c[2]})
        st["mb"] = round(sum(f.stat().st_size for f in sprites.DIR.rglob("*") if f.is_file()) / 1e6, 1) if sprites.DIR.exists() else 0
        return st

    def offline_preparar(self) -> Dict[str, Any]:
        if (getattr(self, "_off", None) or {}).get("activo"):
            return self.offline_estado()
        self._off = {"activo": True, "fase": "Preparando", "hechos": 0, "total": 0, "ok": 0, "no": 0, "err": 0}
        threading.Thread(target=self._offline_hilo, daemon=True).start()
        return self.offline_estado()

    def _offline_hilo(self) -> None:
        from concurrent.futures import ThreadPoolExecutor
        o = self._off
        try:
            # de internet, lo que falte
            o["fase"] = "Calculando lo que falta"
            jobs = [j for j in self._off_trabajos() if not (sprites.DIR / j[0] / j[1]).is_file()]
            o.update({"fase": "Descargando de internet", "hechos": 0, "total": len(jobs)})
            seguidos = {"n": 0}

            def baja(job):
                d, n = job
                if seguidos["n"] >= 12:                # sin internet: no seguir intentándolo
                    o["hechos"] += 1
                    return
                try:
                    data = sprites._fetch(d, n, timeout=15)
                    f = sprites.DIR / d / n
                    f.parent.mkdir(parents=True, exist_ok=True)
                    tmp = f.with_suffix(f.suffix + ".tmp")
                    tmp.write_bytes(data)
                    tmp.replace(f)
                    o["ok"] += 1
                    seguidos["n"] = 0
                except urllib.error.HTTPError as e:
                    if e.code == 404:
                        o["no"] += 1
                        sprites._missing.add(f"{d}/{n}")
                    else:
                        o["err"] += 1
                    seguidos["n"] = 0
                except Exception:
                    o["err"] += 1
                    seguidos["n"] += 1
                o["hechos"] += 1
            with ThreadPoolExecutor(8) as ex:
                list(ex.map(baja, jobs))
            if seguidos["n"] >= 12:
                o["fallo"] = "Ahora no hay internet: púlsalo otra vez cuando tengas conexión y bajará sólo lo que falta."
            sprites._offline_until = 0.0
        except Exception as e:
            o["fallo"] = str(e)[:200]
        finally:
            o["activo"] = False
            o["fase"] = "Listo"
            o["fin"] = time.time()
            self._off_cuenta = None

    # ------------------------------------------------------------------ equipos
    def team_files(self) -> List[Dict[str, str]]:
        out = []
        otras = carpetas_de_otras()    # equipos de otras regulaciones: no se mezclan con los de la activa
        for base in [ROOT / "teams"] + [Path(r) for r in self.rival_dirs]:
            base = base if base.is_absolute() else ROOT / base
            if not base.exists():
                continue
            for f in sorted(base.rglob("*.txt")):
                if any(o in f.parents for o in otras if o not in base.parents and o != base):
                    continue
                try:
                    rel = str(f.relative_to(ROOT))
                except ValueError:
                    rel = str(f.resolve())
                nombre, grupo = self.nombres.de(f, mio=f.parent == ROOT / "teams")
                t = {"path": rel.replace("\\", "/"), "name": nombre, "grupo": grupo, "info": self.nombres.detalle(f)}
                if grupo == "mios":
                    t.update(App._portada(f, nombre))
                out.append(t)
        seen, uniq = set(), []
        for t in out:
            if t["path"] not in seen:
                seen.add(t["path"])
                uniq.append(t)
        orden = {"mios": 0, "torneo": 1, "otros": 2}
        uniq.sort(key=lambda t: (orden.get(t["grupo"], 3), t["name"].lower(), t["path"]))
        # nombres repetidos (mismo par de Megas): se numeran
        total: Dict[str, int] = {}
        for t in uniq:
            total[t["name"]] = total.get(t["name"], 0) + 1
        visto: Dict[str, int] = {}
        for t in uniq:
            if total[t["name"]] > 1:
                visto[t["name"]] = visto.get(t["name"], 0) + 1
                t["name"] = f'{t["name"]} ({visto[t["name"]]})'
        return uniq

    @staticmethod
    def _especies(text: str) -> List[str]:
        """Las especies de un equipo en texto de Showdown («Mote (Especie) @ Objeto» o «Especie @ Objeto»)."""
        out = []
        for blk in re.split(r"\n\s*\n", text.strip()):
            linea = blk.strip().splitlines()[0] if blk.strip() else ""
            if not linea:
                continue
            nom = linea.split("@")[0].strip()
            nom = re.sub(r"\s*\((?:M|F)\)\s*$", "", nom)
            m = re.search(r"\(([^()]+)\)\s*$", nom)
            out.append((m.group(1) if m else nom).strip())
        return out[:6]

    @staticmethod
    def _portada(f: Path, nombre: str) -> Dict[str, Any]:
        """v71: para la portada de tus equipos, sus 6 especies y las 2 del nombre («Froslass + Latios»); si el nombre
        no las dice, las 2 primeras con piedra Mega o, si no, las 2 primeras."""
        try:
            text = f.read_text(encoding="utf-8")
        except Exception:
            return {"pokemon": [], "portada": []}
        esp = App._especies(text)
        norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
        partes = [norm(x) for x in re.split(r"\s*\+\s*|\s+y\s+", nombre or "") if x.strip()]
        portada = []
        for pt in partes:
            for e in esp:
                ne = norm(e)
                if e not in portada and (ne == pt or ne.startswith(pt) or pt.startswith(ne) or
                                         norm(re.sub(r"-Mega.*$", "", e)) == norm(re.sub(r"-?(mega)?[xyz]?$", "", pt))):
                    portada.append(e)
                    break
        if len(portada) < 2:
            megas = [e for blk, e in zip(re.split(r"\n\s*\n", text.strip()), esp) if re.search(r"@\s*\S+ite(\s+[XYZ])?\s*$", blk.strip().splitlines()[0])]
            for e in megas + esp:
                if e not in portada and len(portada) < 2:
                    portada.append(e)
        # con su piedra Mega, la portada enseña la Mega («Raichu-Y» → Raichu-Mega-Y)
        bloques = dict(zip(esp, re.split(r"\n\s*\n", text.strip())))
        def con_mega(e):
            m = re.search(r"@\s*(\S+?)ite(?:\s+([XYZ]))?\s*$", (bloques.get(e) or "").strip().splitlines()[0] if bloques.get(e) else "")
            if not m or m.group(1).lower() in ("eviol", "white herb") or not re.sub(r"[^a-z]", "", e.lower()).startswith(m.group(1).lower()[:4]):
                return e
            return f"{e}-Mega" + (f"-{m.group(2)}" if m.group(2) else "")
        return {"pokemon": esp, "portada": [con_mega(e) for e in portada[:2]]}

    def _tras_mantenimiento(self, tid: str) -> None:
        """Al acabar una tarea de mantenimiento: los nombres de los equipos nuevos y el meta se vuelven a leer."""
        self.nombres = Nombres()
        self._meta_cache = None

    def _n_meta(self) -> int:
        return len([t for t in self.team_files() if t["grupo"] != "mios"])

    def portadas(self) -> Dict[str, Any]:
        """v71: las portadas de tus equipos (al entrar en «Mi equipo»): sus 6 y los 2 del nombre, con tipos y sprites."""
        cache = self.__dict__.setdefault("_portadas_cache", {})
        out = []
        for t in self.team_files():
            if t["grupo"] != "mios":
                continue
            f = ROOT / t["path"]
            try:
                k = (t["path"], f.stat().st_mtime, t["name"])
            except OSError:
                continue
            if k not in cache:
                try:
                    sets = self._read_team(t["path"])
                    with self.lock:
                        cards = self.pool.main.call("sheet", team=sets, mine=True)
                except Exception:
                    continue
                pk = lambda c: {"name": c.get("name"), "spriteid": c.get("spriteid"), "baseSpriteid": c.get("baseSpriteid"),
                                "types": c.get("types") or []}
                base = lambda x: re.sub(r"[^a-z0-9]", "", re.sub(r"-Mega(-[XYZ])?$", "", x or "").lower())
                port = []
                for nm in (t.get("portada") or [])[:2]:
                    c = next((c for c in cards if base(c.get("name")) == base(nm) or base(c.get("baseSpecies")) == base(nm)), None)
                    if c:
                        port.append(pk(c["mega"]) if "-Mega" in nm and isinstance(c.get("mega"), dict) else pk(c))
                cache[k] = {"cards": [pk(c) for c in cards], "portada": port}
            out.append({"path": t["path"], "name": t["name"], **cache[k]})
        return {"equipos": out}

    def delete_team(self, rel: str) -> Dict[str, Any]:
        """v71: quita uno de tus equipos. Nada se borra: el equipo (y su ficha, con tus notas) se mueve a _a_borrar/equipos."""
        rel = str(rel or "").replace("\\", "/")
        t = next((x for x in self.team_files() if x["path"] == rel), None)
        if not t or t["grupo"] != "mios":
            raise ValueError("Sólo se pueden quitar tus equipos")
        dest = ROOT / "_a_borrar" / "equipos"
        dest.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        src = ROOT / rel
        src.replace(dest / f"{stamp}_{src.name}")
        ficha = self._plan_dir() / f"{self._ficha_key(rel)}.json"
        if ficha.exists():
            ficha.replace(dest / f"{stamp}_{ficha.name}")
        try:
            if self.ajustes().get("equipoPred") == rel:
                self.set_ajustes({"equipoPred": ""})
        except Exception:
            pass
        self.nombres = Nombres()
        return {"ok": True, "nombre": t["name"], "movido": f"_a_borrar/equipos/{stamp}_{src.name}"}

    # ------------------------------------------------------------------ perfiles para la hoja del torneo (v71)
    def jugadores(self) -> Dict[str, Any]:
        try:
            d = json.loads((self.logs / "jugadores.json").read_text(encoding="utf-8"))
        except Exception:
            d = {}
        return {"perfiles": d.get("perfiles") or [], "activo": d.get("activo")}

    def jugadores_guardar(self, body: Dict[str, Any]) -> Dict[str, Any]:
        campos = ("nombre", "name", "trainer", "teamname", "switch", "pid", "dob", "support", "div")
        perfiles = []
        for x in (body.get("perfiles") or [])[:30]:
            if not isinstance(x, dict) or not x.get("id"):
                continue
            try:
                t = float(x.get("t") or time.time())
            except (TypeError, ValueError):
                t = time.time()
            perfiles.append({"id": str(x["id"])[:40], "t": t,
                             **{k: str(x.get(k) or "")[:120] for k in campos}})
        d = {"perfiles": perfiles, "activo": body.get("activo") if any(p["id"] == body.get("activo") for p in perfiles) else
             (perfiles[0]["id"] if perfiles else None)}
        f = self.logs / "jugadores.json"
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        tmp.replace(f)
        return d

    def _preparar_equipo(self, source: str) -> Tuple[str, List[str], str]:
        """Un equipo pegado (enlace de pokepast.es o texto de Showdown) adaptado a Champions, normalizado y validado
        para la regulación activa (con los SP estimados si no los trae): (texto, notas, id del paste)."""
        from . import importar as I
        source = (source or "").strip()
        if not source:
            raise ValueError("Pega un enlace de pokepast.es o el equipo en texto de Showdown")
        m = I.PASTE_RE.search(source)
        if m:
            pid = m.group(1).lower()
            cache = ROOT / ".cache_pastes"
            cache.mkdir(exist_ok=True)
            try:
                raw = I.fetch_paste(pid, cache)
            except Exception:
                raise ValueError("No he podido descargar el paste. ¿Tienes internet y el enlace es de pokepast.es?")

        elif "Ability:" in source or re.search(r"^- ", source, re.M):
            pid, raw = "", I.saltos(source)
        else:
            raise ValueError("No reconozco el equipo: pega un enlace de pokepast.es o el texto que exporta Showdown")
        text, notas = I.adapt_to_champions(raw)
        with self.lock:
            try:
                text = self.pool.main.call("normalize", text=text)
            except Exception:
                pass
            v = self.pool.main.call("validate", team=text)
            if not v["ok"] and any(I.SIN_SP in p for p in v["problems"]):
                f = self.pool.main.call("fill_spreads", text=text)
                v2 = self.pool.main.call("validate", team=f["text"])
                if v2["ok"] or not any(I.SIN_SP in p for p in v2["problems"]):
                    text, v = f["text"], v2
                    notas = notas + [f"SP estimados: {', '.join(f['filled'])}"]
        if not v["ok"]:
            raise ValueError(f"El equipo no es válido para {REG.nombre}: " + "; ".join(v["problems"][:3]))
        return text, notas, pid

    def add_team(self, source: str, nombre: str = "") -> Dict[str, Any]:
        """Añade un equipo tuyo (a teams\\) desde un enlace de pokepast.es o el texto de Showdown.
        Lo adapta a Champions, lo valida para la regulación activa y lo guarda con un nombre legible."""
        from . import importar as I
        text, notas, pid = self._preparar_equipo(source)
        carpeta = ROOT / "teams"
        for f in carpeta.glob("*.txt"):
            if f.read_text(encoding="utf-8").strip() == text.strip():
                raise ValueError(f"Ya tienes este equipo: «{self.nombres.de(f, mio=True)[0]}»")
        nombre = (nombre.strip() or nombre_por_pokemon(text))[:80]
        base = I.safe_name(nombre)
        f, n = carpeta / f"{base}.txt", 2
        while f.exists():
            f, n = carpeta / f"{base}_{n}.txt", n + 1
        f.write_text(text, encoding="utf-8")
        guardar_meta(carpeta, {f.stem: {"nombre": nombre, **({"paste": pid} if pid else {})}})
        self.nombres = Nombres()
        return {"path": f"teams/{f.name}", "name": nombre, "grupo": "mios", "notas": notas}

    # ------------------------------------------------------------------ v74: ajustar SP al meta
    SP_MIN_PCT = 5          # objetivos: los Pokémon que salen en al menos este % de los equipos

    def _equipo_mio(self, rel: str) -> Path:
        rel = str(rel or "").replace("\\", "/")
        if not any(t["path"] == rel and t["grupo"] == "mios" for t in self.team_files()):
            raise ValueError("Sólo se pueden ajustar tus equipos")
        return ROOT / rel

    def proponer_sp(self, path: str = "", source: str = "", naturaleza: bool = False) -> Dict[str, Any]:
        """Para un equipo tuyo (path) o uno pegado (source): el reparto de SP que cumple más objetivos frente a los
        sets más usados de la regulación, con lo que gana y lo que pierde cada Pokémon."""
        if path:
            texto = self._equipo_mio(path).read_text(encoding="utf-8")
        else:
            texto, _, _ = self._preparar_equipo(source)
        # v75: un objetivo por cada set común del Pokémon, con su parte del peso; si hay varios, se dice cuál
        objetivos = []
        for base, m in self._sets_meta().items():
            if m["pct"] < self.SP_MIN_PCT:
                continue
            vs = m.get("variantes") or [{"set": m["set"], "parte": 1.0}]
            tot = sum(v["parte"] for v in vs) or 1          # las variantes comunes reparten todo el peso del Pokémon
            for v in vs:
                nombre = f"{base} ({v.get('etiqueta') or v['set'].get('item') or 'sin objeto'})" if len(vs) > 1 else base
                objetivos.append({"set": v["set"], "pct": round(m["pct"] * v["parte"] / tot, 1), "nombre": nombre})
        team = self.pool.main.call("import", text=texto)
        # Se reparte por Pokémon entre los procesos del motor (sin el principal si hay más, para que la app siga
        # respondiendo); cada proceso tiene su propio turno, así que no hace falta el bloqueo general.
        engines = list(getattr(self.pool, "engines", None) or [self.pool.main])
        if len(engines) > 1:
            engines = engines[1:]
        grupos = [[i for i in range(len(team)) if i % len(engines) == j] for j in range(len(engines))]
        trabajos = [(e, g) for e, g in zip(engines, grupos) if g]
        pide = lambda e, g: e.call("sp_optimo", team=team, objetivos=objetivos, naturaleza=bool(naturaleza), solo=g)["mons"]
        ex = getattr(self.pool, "exec", None)
        if ex is not None and len(trabajos) > 1:
            partes = [f.result() for f in [ex.submit(pide, e, g) for e, g in trabajos]]
        else:
            partes = [pide(e, g) for e, g in trabajos]
        mons = sorted((m for p in partes for m in p), key=lambda m: m.get("i", 0))
        return {"texto": texto, "mons": mons, "objetivos": len({o["set"].get("species") for o in objetivos})}

    def aplicar_sp(self, texto: str, cambios: List[Dict[str, Any]], path: str = "") -> Dict[str, Any]:
        """Pone los SP (y la naturaleza) elegidos. Con path, guarda el equipo: la versión anterior va a _a_borrar/equipos
        y la ficha se rehará al abrirla (las notas se quedan)."""
        cambios = [c for c in (cambios or []) if isinstance(c, dict) and isinstance(c.get("i"), int)]
        if not cambios:
            return {"texto": texto, **({"path": path} if path else {})}
        with self.lock:
            nuevo = self.pool.main.call("sp_aplicar", text=texto, cambios=cambios)["text"]
            v = self.pool.main.call("validate", team=nuevo)
        if not v["ok"]:
            raise ValueError("Con esos SP el equipo no es válido: " + "; ".join(v["problems"][:3]))
        if not path:
            return {"texto": nuevo}
        f = self._equipo_mio(path)
        dest = ROOT / "_a_borrar" / "equipos"
        dest.mkdir(parents=True, exist_ok=True)
        f.replace(dest / f"{time.strftime('%Y%m%d-%H%M%S')}_{f.name}")
        f.write_text(nuevo, encoding="utf-8")
        ficha = self._plan_dir() / f"{self._ficha_key(path)}.json"
        if ficha.exists():
            try:
                d = json.loads(ficha.read_text(encoding="utf-8"))
                d["v"] = 0                    # se rehace al abrirla (ficha_start), conservando las notas
                ficha.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            except Exception:
                pass
        return {"texto": nuevo, "path": path}

    def nombre_equipo(self, rel: str) -> str:
        """Nombre legible de un equipo (para enseñarlo; en los registros se guarda el nombre del archivo)."""
        rel = str(rel).replace("\\", "/")
        for t in self.team_files():
            if t["path"] == rel:
                return t["name"]
        f = Path(rel)
        f = f if f.is_absolute() else ROOT / f
        return self.nombres.de(f, mio=f.parent == ROOT / "teams")[0]

    def _read_team(self, rel: str) -> List[Dict[str, Any]]:
        if rel not in {t["path"] for t in self.team_files()}:
            raise ValueError("equipo desconocido")
        p = (ROOT / rel).resolve()
        with self.lock:
            return self.pool.main.call("import", text=p.read_text(encoding="utf-8"))

    # ------------------------------------------------------------------ ejercicios
    FASES = ("mixto", "lead", "medio", "final")

    def new_position(self, my_team: str, rival: str, kind: str, realistic: bool = True) -> Dict[str, Any]:
        """Una posición nueva. Todas son «decisiones críticas» (donde equivocarse cuesta) de la fase pedida; la
        siguiente con los mismos ajustes se prepara mientras resuelves ésta, así que sale al momento."""
        if kind in ("critica", "lectura"):      # nombres de antes de la v36
            kind = "mixto"
        if kind.startswith("focus"):
            return self._focus_position(my_team, rival, kind, realistic)
        if kind not in self.FASES:
            raise ValueError(f"Fase desconocida: {kind}")
        clave = (my_team, rival, kind, bool(realistic))
        datos = self._tomar_preparada(clave)
        if datos is None:
            with self._primer_plano():            # lo de segundo plano se aparta mientras esperas
                datos = self._generar(my_team, rival, kind)
        pos, ours, theirs, rival_file, crit = datos
        out = self._present(pos, ours, theirs, my_team, rival_file, realistic,
                            despues=lambda: self._preparar_siguiente(clave))
        self.positions[out["id"]].update({"difficulty": crit["difficulty"], "critical": crit})
        out["critical"] = crit
        return out

    def _generar(self, my_team: str, rival: str, kind: str, fondo: bool = False):
        ours = self._read_team(my_team)
        with self.lock:
            v = self.pool.main.call("validate", team=ours)
        if not v["ok"]:
            raise ValueError(f"Tu equipo no es válido para {REG.nombre}: " + "; ".join(v["problems"][:3]))
        rival_file = self._pick_rival(my_team, rival)
        theirs = self._read_team(rival_file)
        pos, crit = self._critical_position(ours, theirs, None if kind == "mixto" else kind, ceder=fondo)
        return pos, ours, theirs, rival_file, crit

    MAX_PREPARADAS = 4       # posiciones ya generadas que se guardan a la vez (una por equipo, rival y fase)

    def _tomar_preparada(self, clave):
        """La posición ya generada para esos ajustes (si se está generando, la espera). Se gasta al usarla."""
        lista = self._siguiente.get(clave)
        datos = None
        if lista:
            lista["event"].wait(timeout=90)
            datos = lista.get("datos")
        self._siguiente.pop(clave, None)
        return datos

    def _preparar_siguiente(self, clave) -> None:
        """La siguiente posición con los mismos ajustes (equipo, rival, fase), en segundo plano. Se guardan varias
        (hasta MAX_PREPARADAS, de ajustes distintos), así que pasar de un modo a otro no obliga a esperar."""
        if clave in self._siguiente:
            return
        lista = {"event": threading.Event()}
        self._siguiente[clave] = lista
        while len(self._siguiente) > self.MAX_PREPARADAS:      # se olvida la más antigua
            self._siguiente.pop(next(iter(self._siguiente)))
        try:
            with self._gen_lock:                   # de una en una: no se pisan entre ellas
                lista["datos"] = self._generar(*clave[:3], fondo=True)
        except Exception as e:
            lista["error"] = str(e)
        finally:
            lista["event"].set()

    def preparar(self, my_team: str, kinds: List[str], rival: str = "", _sync: bool = False) -> Dict[str, Any]:
        """Calienta la app: genera ya la primera posición de esas fases (al abrir la app o empezar la sesión) o la
        primera pregunta de velocidades («quiz»), para que cuando la pidas salga al momento. Va en segundo plano y
        se aparta si estás esperando otra cosa."""
        claves = [(my_team, rival, k, True) for k in dict.fromkeys(kinds) if k in self.FASES]
        claves = [c for c in claves if c not in self._siguiente]
        quiz = "quiz" in kinds and (my_team, "", "mix") not in self._quiz_listas
        if quiz:
            self._quiz_preparar((my_team, "", "mix"))
        preview = "preview" in kinds and (my_team, "", True) not in self._pv_sig
        if preview:
            threading.Thread(target=self._preparar_preview, args=(my_team, "", True), daemon=True).start()

        def run():
            for c in claves:
                self._preparar_siguiente(c)
        if claves:
            run() if _sync else threading.Thread(target=run, daemon=True).start()
        return {"preparando": [c[2] for c in claves] + (["quiz"] if quiz else []) + (["preview"] if preview else [])}

    def _focus_position(self, my_team: str, rival: str, kind: str, realistic: bool) -> Dict[str, Any]:
        """Ejercicios dirigidos: posiciones en las que importa esa categoría (o tu punto más débil)."""
        ours = self._read_team(my_team)
        rival_file = self._pick_rival(my_team, rival)
        theirs = self._read_team(rival_file)
        focus = kind.split(":", 1)[1] if ":" in kind else ((self.debil.stats()["peor"] or {}).get("cat") or "protect")
        if focus not in CATEGORIAS:
            focus = "protect"
        pos = None
        for i in range(40):
            k = random.choice(["lead", "medio", "medio", "final"])
            if i and i % 8 == 0 and not rival:
                rival_file = self._pick_rival(my_team, rival)
                theirs = self._read_team(rival_file)
            with self.lock:
                cand = self.pool.main.call("gen_position", ours=ours, theirs=theirs, kind=k, maxAlive=2)
                tags = self.pool.main.call("position_tags", state=cand["state"])["tags"]
            if focus in tags:
                pos = cand
                break
        if pos is None:
            raise ValueError(f"No encuentro posiciones de «{CATEGORIAS[focus]}» con tu equipo; prueba otra categoría")
        out = self._present(pos, ours, theirs, my_team, rival_file, realistic)
        self.positions[out["id"]]["focus"] = {"cat": focus, "label": CATEGORIAS[focus]}
        out["focus"] = {"cat": focus, "label": CATEGORIAS[focus]}
        return out

    def _critical_position(self, ours, theirs, fase: Optional[str] = None, ceder: bool = False):
        """Busca una posición en la que equivocarse cuesta: la jugada que más tienta pierde bastante o casi
        todas las opciones son claramente peores que la mejor. Los finales ya decididos se descartan."""
        best_pos, best_crit = None, None
        for attempt in range(14):
            if ceder:
                self._ceder()
            k = fase or random.choices(["medio", "final", "lead"], weights=[0.45, 0.35, 0.2])[0]
            with self.lock:
                pos = self.pool.main.call("gen_position", ours=ours, theirs=theirs, kind=k, maxAlive=2)
            res = self.pool.search([pos["state"]], K=8, Kopp=8, seeds=6, mega_policy="free")
            M, col = res["matrix"], res["col"]
            bad = set(res.get("bad_rows", []))
            valid = [i for i in range(len(M)) if i not in bad]
            if len(valid) < 3:
                continue
            q = [sum(M[i][j] * col[j] for j in range(len(col))) for i in range(len(M))]
            if self._is_endgame(pos["state"]) and (min(q[i] for i in valid) > 0.75 or max(q[i] for i in valid) < -0.75):
                continue                                   # final ya decidido
            prior = [o.get("prior", 0) for o in res["ours"]]
            best = max(valid, key=lambda i: q[i])
            pt = max(valid, key=lambda i: prior[i])
            trap = q[best] - q[pt]
            qs = sorted((q[i] for i in valid), reverse=True)
            spread = qs[0] - qs[len(qs) // 2]
            diff = difficulty_from(q, prior, valid)
            crit = {"difficulty": round(diff), "trap": round(trap, 3), "spread": round(spread, 3), "kind": k, "mode": "critica"}
            if best_crit is None or diff > best_crit["difficulty"]:
                best_pos, best_crit = pos, crit
            if trap >= LOSS_ERROR or (spread >= 0.35 and diff >= 1400):
                return pos, crit
        if best_pos is None:
            raise ValueError("No encontré una posición así con estos equipos; prueba con otro rival")
        return best_pos, best_crit

    def _register(self, entry: Dict[str, Any]) -> str:
        pid = uuid.uuid4().hex[:12]
        self.positions[pid] = entry
        if len(self.positions) > 200:
            for k in list(self.positions)[:100]:
                self.positions.pop(k, None)
        return pid

    def _vista(self, pos, ours, theirs, realistic):
        """Lo que se ve de una posición: el campo, las dos hojas y si el banquillo rival está oculto."""
        with self.lock:
            view = self.pool.main.call("describe", state=pos["state"])
            sheet = self.pool.main.call("sheet", team=theirs)
            my_sheet = self.pool.main.call("sheet", team=ours, mine=True)
        hidden = pos["kind"] == "lead" or realistic
        if pos["kind"] == "lead":
            view["sides"][1]["pokemon"] = [m for m in view["sides"][1]["pokemon"] if m["active"]]
        elif realistic:
            unseen = {p["set"]["species"] for p in pos["state"]["sides"][1]["pokemon"] if not p.get("revealed", True)}
            view["sides"][1]["pokemon"] = [m for m in view["sides"][1]["pokemon"]
                                           if not any(m["name"] == u or m["baseSpecies"] == u or u.startswith(m["baseSpecies"] + "-") for u in unseen)]
        return view, sheet, my_sheet, hidden

    def _present(self, pos, ours, theirs, my_team, rival_file, realistic, review=None, despues=None) -> Dict[str, Any]:
        """Prepara lo que ve la interfaz de una posición (nueva o de repaso)."""
        # en los leads el banquillo rival aún no se ha visto; en modo realista tampoco los que no ha sacado
        view, sheet, my_sheet, hidden = self._vista(pos, ours, theirs, realistic)
        pid = self._register({"pos": pos, "rival": Path(rival_file).stem, "t0": time.time(), "ours": ours, "theirs": theirs,
                              "my_team": my_team, "rival_file": rival_file, "realistic": realistic,
                              "review_id": review["id"] if review else None})
        self._preparar(self.positions[pid], despues)
        return {"id": pid, "kind": pos["kind"], "turn": pos["turn"], "rival": self.nombre_equipo(rival_file),
                "preview": pos["preview"], "hiddenBench": hidden, "view": view, "theirsSheet": sheet,
                "sheets": {"ours": my_sheet, "theirs": sheet}, "realistic": realistic,
                "review": self._review_info(review)}

    # ------------------------------------------------------------------ mientras piensas
    def _primer_plano(self):
        """Mientras dura, el trabajo en segundo plano (la próxima posición) se aparta en cuanto puede."""
        app = self

        class _Ctx:
            def __enter__(self):
                with app._fg_cv:
                    app._fg += 1

            def __exit__(self, *a):
                with app._fg_cv:
                    app._fg -= 1
                    app._fg_cv.notify_all()
        return _Ctx()

    def quieto(self, on: bool) -> Dict[str, Any]:
        """Mientras ves la animación del turno, el trabajo en segundo plano se aparta (como si esperaras algo).
        Se suelta solo a los 20 s por si la ventana se cierra a medias."""
        with self._fg_cv:
            n = getattr(self, "_quieto", 0)
            if on and n == 0:
                self._fg += 1
                self._quieto = 1
                ficha = self._quieto_ficha = object()
                threading.Timer(20, lambda: self._soltar_quieto(ficha)).start()
            elif not on and n:
                self._soltar_quieto(getattr(self, "_quieto_ficha", None), ya_bloqueado=True)
        return {"ok": True}

    def _soltar_quieto(self, ficha, ya_bloqueado: bool = False) -> None:
        def soltar():
            if getattr(self, "_quieto", 0) and getattr(self, "_quieto_ficha", None) is ficha:
                self._quieto = 0
                self._fg -= 1
                self._fg_cv.notify_all()
        if ya_bloqueado:
            soltar()
        else:
            with self._fg_cv:
                soltar()

    def _ceder(self) -> None:
        """Lo llama el trabajo en segundo plano entre paso y paso: si estás esperando algo, espera a que acabe."""
        with self._fg_cv:
            self._fg_cv.wait_for(lambda: self._fg == 0, timeout=120)

    def _mundos(self, entry, n: Optional[int] = None) -> List[Dict[str, Any]]:
        state = entry["pos"]["state"]
        if not entry.get("realistic"):
            return [state]
        # lo que tú sabes: su hoja abierta (sin SP ni naturaleza) y los Pokémon que ya ha sacado
        with self.lock:
            return self.pool.main.call("realistic_worlds", state=state, sheet=entry["theirs"], n=n or self.N_WORLDS,
                                       seed=random.randint(1, 10 ** 6))["worlds"]

    def _preparar(self, entry, despues=None) -> None:
        """Mientras piensas tu jugada, la app ya simula la posición (y, en un final, las mejores jugadas hasta el
        final). Al confirmar sólo falta tu jugada si no estaba entre las candidatas: el veredicto sale casi al momento
        y es el mismo que si se calculara entonces (mismos mundos y semillas)."""
        pre = {"event": threading.Event(), "event2": threading.Event()}
        entry["pre"] = pre
        self._prep_n = gen = getattr(self, "_prep_n", 0) + 1

        def run():
            try:
                with self._prep_lock:                  # de una en una; si ya hay otra posición más nueva, ésta se salta
                    if gen != self._prep_n:
                        return
                    self._preparar_ya(entry, pre, gen)
            except Exception as e:  # si falla, se calcula al confirmar como siempre
                pre["error"] = str(e)
            finally:
                pre["event"].set()
            # la segunda opinión (las 3 mejores jugadas mirando dos turnos), para comprobar un error sin esperar
            try:
                with self._prep_lock:
                    if gen == self._prep_n and pre.get("raw") and not self._is_endgame(entry["pos"]["state"]):
                        r1 = self.pool.resolve(pre["raw"])
                        M1, c1 = r1["matrix"], r1["col"]
                        q1 = [sum(M1[i][j] * c1[j] for j in range(len(c1))) for i in range(len(M1))]
                        pre["raw2t"] = self._raw_2t(pre["worlds"], [], self.K, self.SEEDS,
                                                    self._filas_2t(q1, set(r1.get("bad_rows", [])), r1["ours"]))
            except Exception:
                pass
            finally:
                pre["event2"].set()
            if despues and gen == self._prep_n:       # después, lo siguiente (p. ej. la próxima posición)
                despues()
        threading.Thread(target=run, daemon=True).start()

    def _preparar_ya(self, entry, pre, gen) -> None:
        worlds = self._mundos(entry)
        raw = self.pool.search_raw(worlds, K=self.K, Kopp=self.K, seeds=self.SEEDS, mega_policy="free")
        pre.update(worlds=worlds, raw=raw)
        if not self._is_endgame(entry["pos"]["state"]) or gen != self._prep_n:
            return
        # en un final, además, las mejores jugadas contra sus respuestas probables jugadas hasta el final
        res = self.pool.resolve(raw)
        M, col = res["matrix"], res["col"]
        bad = set(res["bad_rows"])
        q = [sum(M[i][j] * col[j] for j in range(len(col))) for i in range(len(M))]
        valid = [i for i in range(len(q)) if i not in bad]
        if valid:
            best = max(valid, key=lambda i: q[i])
            top = [best] + sorted((i for i in valid if i != best), key=lambda i: -q[i])[:5]
            pre["eg"] = self._endgame_cells(worlds, [], self.K, top, self._endgame_cols(col))

    @staticmethod
    def _is_endgame(state) -> bool:
        """Final: a cada bando le quedan 2 Pokémon o menos (contando el banquillo)."""
        alive = lambda side: sum(1 for p in side["pokemon"] if not p.get("fainted") and (p.get("hp") is None or p["hp"] > 0))
        return all(alive(sd) <= 2 for sd in state["sides"])

    @staticmethod
    def _core_matrix(res, mine, best) -> Optional[Dict[str, Any]]:
        """El corazón del «50/50»: las jugadas que usa el equilibrio (y la tuya) contra sus respuestas probables."""
        row, col, M = res["row"], res["col"], res["matrix"]
        rows = sorted((i for i in range(len(row)) if row[i] >= 0.1), key=lambda i: -row[i])[:4]
        for extra in (best, mine):
            if extra not in rows:
                rows.append(extra)
        cols = sorted((j for j in range(len(col)) if col[j] >= 0.1), key=lambda j: -col[j])[:4]
        if len(cols) < 2 or sum(1 for i in rows if row[i] >= 0.15) < 2:
            return None
        return {"rows": [{"label": res["ours"][i]["label"], "p": round(row[i], 3), "mine": i == mine, "best": i == best} for i in rows],
                "cols": [{"label": res["theirs"][j]["label"], "p": round(col[j], 3)} for j in cols],
                "m": [[round(M[i][j], 3) for j in cols] for i in rows]}

    EG = {"K2": 3, "maxTurns": 10}    # finales: mini-juego de 3x3 por turno, hasta 10 turnos
    EG_SEEDS = 12

    @staticmethod
    def _endgame_rows(q, mine, best, valid) -> List[int]:
        rows: List[int] = []
        for i in [mine, best] + sorted(valid, key=lambda i: -q[i])[:4]:
            if i not in rows:
                rows.append(i)
        return rows[:5]

    @staticmethod
    def _endgame_cols(col) -> List[int]:
        order = sorted(range(len(col)), key=lambda j: -col[j])
        return [j for j in order if col[j] >= 0.03][:5] or order[:1]

    def _endgame_cells(self, worlds, extras, K, rows, cols, cache: Optional[Dict] = None) -> Dict:
        """Valor (jugando hasta el final) de las celdas rows × cols: {(i, j): (suma, n)}. Con caché sólo se simulan
        las que faltan (cada celda usa siempre las mismas semillas, así que da lo mismo cuándo se calcule)."""
        cache = cache if cache is not None else {}
        falta = [(i, j) for i in rows for j in cols if (i, j) not in cache]
        if falta:
            fr = sorted({i for i, _ in falta})
            fc = sorted({j for _, j in falta})
            raw = self.pool.search_raw(worlds, K=K, Kopp=K, seeds=self.EG_SEEDS, extra_ours=extras, mega_policy="free",
                                       endgame=self.EG, only_rows=fr, only_cols=fc)
            for i in fr:
                for j in fc:
                    if (i, j) not in cache:
                        cache[(i, j)] = (raw["S"][i][j], raw["N"][i][j], i in raw["bad_rows"], j in raw["bad_cols"])
        return cache

    def _endgame(self, worlds, extras, K, res, q, mine, best, valid, cache: Optional[Dict] = None) -> Dict[str, Any]:
        """En un final (≤ 2 Pokémon por bando) refina las mejores jugadas jugando la partida hasta el final."""
        rows = self._endgame_rows(q, mine, best, valid)
        cols = self._endgame_cols(res["col"])
        cells = self._endgame_cells(worlds, extras, K, rows, cols, cache)

        def val(i, j):
            S_, N_, bi, bj = cells[(i, j)]
            return S_ / N_ if N_ else (-1.0 if bi else (1.0 if bj else 0.0))
        sub = [[val(i, j) for j in cols] for i in rows]
        from .solver import regret_matching
        row2, col2, v2 = regret_matching(sub)
        q2 = {i: sum(sub[a][b] * col2[b] for b in range(len(cols))) for a, i in enumerate(rows)}
        return {"rows": rows, "cols": cols, "sub": sub, "row2": dict(zip(rows, row2)), "endgame": True,
                "col2": dict(zip(cols, col2)), "q2": q2, "value": v2, "best": max(rows, key=lambda i: q2[i])}

    def _valorar(self, state, worlds, extras, K, res, mine, aceptable: str, eg_cache: Optional[Dict] = None) -> Dict[str, Any]:
        """Lo común a un ejercicio y a un turno de «Analizar partida»: valor de cada jugada (en un final, jugando
        hasta el final), experiencia, pérdida y veredicto."""
        ours, M, row, col = res["ours"], res["matrix"], res["row"], res["col"]
        bad = set(res.get("bad_rows", []))
        q = [sum(M[i][j] * col[j] for j in range(len(col))) for i in range(len(M))]
        valid = [i for i in range(len(q)) if i not in bad]
        best = best1 = max(valid, key=lambda i: q[i])
        la = None
        if self._is_endgame(state):
            try:
                la = self._endgame(worlds, extras, K, res, q, mine, best, valid, eg_cache)
            except Exception as e:  # si falla, se queda el análisis de 1 turno
                print("final:", e)
        if la:
            # en un final manda la matriz jugada hasta el final (sólo las mejores jugadas y respuestas probables)
            best = la["best"]
            loss = max(0.0, la["q2"][best] - la["q2"][mine])
            eq_mine = la["row2"][mine]
            exp_res = dict(res)
            exp_res["matrix"] = [list(r) for r in M]
            for a, i in enumerate(la["rows"]):
                for b, j in enumerate(la["cols"]):
                    exp_res["matrix"][i][j] = la["sub"][a][b]
            exp_res["row"] = [la["row2"].get(i, 0.0) for i in range(len(M))]
            exp_res["col"] = [la["col2"].get(j, 0.0) for j in range(len(col))]
            q_exp = [la["q2"].get(i, -9.0) for i in range(len(M))]
            qm = dict(la["q2"])
        else:
            loss = max(0.0, q[best] - q[mine])
            eq_mine = row[mine]
            exp_res, q_exp = res, q
            qm = {i: q[i] for i in valid}
        # experiencia: lo que suelen jugar los jugadores fuertes (desempata y aporta lo que el cálculo no ve)
        lp = self._policy_lp(worlds[0], ours)
        best, loss = V.ajuste_experiencia(qm, mine, best, loss, eq_mine, lp, self._policy_cfg())
        verdict, tone, pts, prudent = V.veredicto(
            loss, eq_mine, lambda: self._plan_vs_attack(ours[mine]["choice"], ours[best]["choice"]), aceptable)
        # v65: riesgo. Entre las jugadas que no pierden mucho valor, la más segura (peor caso menos malo frente a las
        # respuestas plausibles del rival). En un final, sobre su tabla jugada hasta el final.
        riesgo = None
        try:
            if la:
                filas, cols = list(la["rows"]), list(la["cols"])
                Rk = V.riesgo_tabla(la["sub"], [la["q2"].get(i, -9.0) for i in filas], list(range(len(filas))),
                                    filas.index(mine) if mine in filas else -1, [la["col2"].get(c, 0.0) for c in cols])
                R = {"segura": filas[Rk["segura"]] if 0 <= Rk["segura"] < len(filas) else mine,
                     "peor": {filas[a]: cols[b] for a, b in Rk["peor"].items()},
                     "peor_valor": {filas[a]: x for a, x in Rk["peor_valor"].items()}, "riesgo": Rk["riesgo"]}
            else:
                R = V.riesgo_tabla(M, q, valid, mine, col)
            t = V.veredicto_riesgo(tone, prudent, R["riesgo"], pts)
            if t:
                if t[3] != "segura":
                    verdict, tone, pts = t[0], t[1], t[2]
                riesgo = {"segura": R["segura"], "peor": R["peor"], "peor_valor": R["peor_valor"],
                          "valor": R["riesgo"], "franja": t[3]}
        except Exception as e:      # si falla, se queda el veredicto por valor
            print("riesgo:", e)
        options = sorted(({"label": ours[i]["label"], "q": round(q[i], 3), "eq": round(row[i], 3), "mine": i == mine,
                           "best": i == best,
                           **({"q2": round(la["q2"][i], 3), "eq2": round(la["row2"][i], 3)} if la and i in la["q2"] else {})}
                          for i in valid), key=lambda o: (-o.get("q2", -9), -o["q"]))
        expected = sorted(({"label": res["theirs"][j]["label"], "p": round(col[j], 3)} for j in range(len(col)) if col[j] >= 0.03),
                          key=lambda o: -o["p"])
        # v69: lo más probable que haga el rival (mitad «juega bien», mitad experiencia; sólo información)
        ch = res.get("col_probable")
        probable = None
        if ch:
            jh = max(range(len(ch)), key=lambda j: ch[j])
            probable = {"label": res["theirs"][jh]["label"], "p": round(ch[jh], 3)}
        return {"probable": probable, "q": q, "valid": valid, "bad": bad, "best": best, "best1": best1, "la": la, "loss": loss,
                "eq_mine": eq_mine, "exp_res": exp_res, "q_exp": q_exp, "lp": lp, "verdict": verdict, "tone": tone,
                "pts": pts, "prudent": prudent, "options": options, "expected": expected, "riesgo": riesgo,
                "experiencia": self._exp_summary(lp, valid, ours) if lp else None}

    def _bloque_peor(self, worlds, res, i: int, R: Dict[str, Any]) -> Dict[str, Any]:
        """v65: el peor caso de la jugada i: qué respuesta del rival y quién cae (probabilidad ≥ 0,3; vacío si el
        motor no puede reproducirla en ese mundo posible)."""
        j = R["peor"].get(i)
        caen: List[list] = []
        if j is not None:
            try:
                with self.lock:
                    o = self.pool.main.call("outcome", state=worlds[0], ours=res["ours"][i]["choice"],
                                            theirs=[{"choice": res["theirs"][j]["choice"], "w": 1}], seeds=6)
                for lado, quien in ((0, "tuyo"), (1, "suyo")):
                    for m in (o.get("mons") or [[], []])[lado]:
                        if m.get("ko", 0) >= 0.3:
                            caen.append([m["name"], round(m["ko"], 2), quien])
            except Exception:
                caen = []
        return {"label": res["ours"][i]["label"], "respuesta": res["theirs"][j]["label"] if j is not None else "",
                "peor": round(R["peor_valor"].get(i, 0.0), 3), "caen": caen}

    def _riesgo_out(self, worlds, res, mine: int, riesgo: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        """v65: lo que ve la interfaz del riesgo (sólo si tu jugada es arriesgada o un fallo por riesgo)."""
        if not riesgo or riesgo["franja"] not in ("arriesgada", "fallo"):
            return None
        return {"franja": riesgo["franja"], "valor": round(riesgo["valor"], 3),
                "tuya": self._bloque_peor(worlds, res, mine, riesgo),
                "segura": self._bloque_peor(worlds, res, riesgo["segura"], riesgo)}

    def _endgame_lines(self, state, res, la, mine, best) -> Dict[str, Any]:
        """Líneas esperadas (hasta el final) con la mejor jugada y con la tuya, contra su respuesta más probable."""
        j = max(la["col2"], key=la["col2"].get)
        th = res["theirs"][j]
        out = {}
        with self.lock:
            for key, i in (("best", best), ("mine", mine)):
                if key == "mine" and mine == best:
                    continue
                try:
                    out[key] = self.pool.main.call("endgame_line", state=state, ours=res["ours"][i]["choice"], theirs=th["choice"],
                                                   oursLabel=res["ours"][i]["label"], theirsLabel=th["label"])
                except Exception:
                    pass
        return out

    OTRA_TANDA = 500      # desplazamiento de semillas de la segunda opinión (otra tanda independiente)

    def _segunda_opinion(self, state, worlds2, raw2, extras, K, seeds, choice_rows, aceptable):
        """El mismo análisis con otros mundos posibles y otras tiradas. Devuelve su valoración (para V.confirmar)."""
        if raw2 is None:
            res2 = self.pool.search(worlds2, K=K, Kopp=K, seeds=seeds, extra_ours=extras, mega_policy="free",
                                    seed_offset=self.OTRA_TANDA)
        else:
            falta = [x for x in extras if not any(o["choice"] == x["choice"] for o in raw2["ours"])]
            if falta:
                extra = self.pool.search_raw(worlds2, K=K, Kopp=K, seeds=seeds, extra_ours=falta, mega_policy="free",
                                             only_rows=list(range(len(raw2["ours"]), len(raw2["ours"]) + len(falta))),
                                             seed_offset=self.OTRA_TANDA)
                raw2 = self.pool.merge(raw2, extra)
            res2 = self.pool.resolve(raw2)
        ours2, M2, col2 = res2["ours"], res2["matrix"], res2["col"]
        bad2 = set(res2.get("bad_rows", []))
        q2 = [sum(M2[i][j] * col2[j] for j in range(len(col2))) for i in range(len(M2))]
        filas = [i for i, o in enumerate(ours2) if o["choice"] in choice_rows and i not in bad2]
        if not filas:
            return None
        mine2 = max(filas, key=lambda i: q2[i])
        return self._valorar(state, worlds2, extras, K, res2, mine2, aceptable)

    @staticmethod
    def _top_filas(q, bad, n=3):
        return sorted(i for i in sorted((i for i in range(len(q)) if i not in bad), key=lambda i: -q[i])[:n])

    # v64: qué jugadas se miran a dos turnos. «3»: las 3 mejores (como hasta la v63). «4p»: las 4 mejores y, además,
    # las 2 mejores jugadas de plan (proteger, cambiar, estado, control de velocidad), que el cálculo de un turno
    # infravalora. Se puede elegir con ROOBOT_2T para comparar las dos con los mismos casos.
    MODO_2T = "3"

    def _filas_2t(self, q, bad, ours, top=None):
        modo = os.environ.get("ROOBOT_2T") or self.MODO_2T
        if modo != "4p":
            return self._top_filas(q, bad, top or 3)
        filas = set(self._top_filas(q, bad, max(4, top or 4)))
        plan = []
        for i in sorted((i for i in range(len(q)) if i not in bad and i not in filas), key=lambda i: -q[i]):
            try:
                if "plan" in self._slot_kinds(ours[i]["choice"]):
                    plan.append(i)
            except Exception:
                pass
            if len(plan) >= 2:
                break
        return sorted(filas | set(plan))

    def _raw_2t(self, worlds, extras, K, seeds, filas):
        return self.pool.search_raw(worlds, K=K, Kopp=K, seeds=seeds, extra_ours=extras, mega_policy="free",
                                    lookahead={"K2": 3}, only_rows=filas, seed_offset=self.OTRA_TANDA)

    def _opinion_2t(self, worlds, res, q, mine, extras, K, seeds, aceptable, previo=None, top=3):
        """Segunda opinión mirando DOS turnos: tu jugada y las 3 mejores, contra todas las respuestas del rival, y en
        cada caso un turno más (mini-juego 3×3). Se compara con la estrategia del rival de la primera búsqueda.
        previo: lo ya calculado mientras pensabas (las 3 mejores); entonces sólo falta tu fila."""
        ours, col = res["ours"], res["col"]
        bad = set(res.get("bad_rows", []))
        filas = sorted(set(self._filas_2t(q, bad, ours, top)) | {mine})
        mismos = lambda r: [o["choice"] for o in r["ours"]][:len(ours)] == [o["choice"] for o in ours][:len(r["ours"])]
        fS, fN = {}, {}
        if previo and mismos(previo):
            for i in filas:
                if i < len(previo["ours"]) and any(previo["N"][i]):
                    fS[i], fN[i] = previo["S"][i], previo["N"][i]
        falta = [i for i in filas if i not in fS]
        if falta:
            extra = self._raw_2t(worlds, extras, K, seeds, falta)
            if not mismos(extra):
                return None                            # (no debería pasar: mismos mundos, mismos candidatos)
            for i in falta:
                fS[i], fN[i] = extra["S"][i], extra["N"][i]
        q2 = {}
        for i in filas:
            tot = [(fS[i][j] / fN[i][j], col[j]) for j in range(len(col)) if fN[i][j]]
            w = sum(c for _, c in tot)
            if w > 0.5:
                q2[i] = sum(v * c for v, c in tot) / w
        if mine not in q2 or len(q2) < 2:
            return None
        best2 = max(q2, key=q2.get)
        loss2 = max(0.0, q2[best2] - q2[mine])
        verdict, tone, pts, prudent = V.veredicto(
            loss2, 0.0, lambda: self._plan_vs_attack(ours[mine]["choice"], ours[best2]["choice"]), aceptable)
        return {"verdict": verdict, "tone": tone, "pts": pts, "prudent": prudent, "loss": loss2, "best": best2}

    def evaluate(self, pid: str, choice: str, label: str, otra_vez: bool = False) -> Dict[str, Any]:
        with self._primer_plano():
            return self._evaluate(pid, choice, label, otra_vez)

    def _evaluate(self, pid: str, choice: str, label: str, otra_vez: bool = False, fondo: bool = False) -> Dict[str, Any]:
        """otra_vez: repetir la misma posición tras verla resuelta. Se corrige igual, pero no cuenta (ni rating, ni
        registro, ni errores para repasar): ya sabes la solución.
        fondo (v64, «Mis dudas»): el doble de mundos posibles y de tiradas, y siempre también mirando dos turnos."""
        entry = self.positions.get(pid)
        if not entry or "pos" not in entry:
            raise ValueError("Ejercicio caducado; pide uno nuevo")
        state = entry["pos"]["state"]
        secs = time.time() - entry["t0"]
        K, out_seeds = self.K, 6
        SEEDS = self.SEEDS * 2 if fondo else self.SEEDS
        extras = [{"choice": choice, "label": label}]
        pre = entry.get("pre")
        if pre:
            pre["event"].wait(timeout=120)
        eg_cache = None
        if pre and pre.get("raw"):
            worlds, raw = pre["worlds"], pre["raw"]
            if not any(o["choice"] == choice for o in raw["ours"]):
                # tu jugada no estaba entre las candidatas: sólo se simula su fila
                extra = self.pool.search_raw(worlds, K=K, Kopp=K, seeds=self.SEEDS, extra_ours=extras, mega_policy="free",
                                             only_rows=[len(raw["ours"])])
                raw = self.pool.merge(raw, extra)
            res = self.pool.resolve(raw)
            eg_cache = dict(pre.get("eg") or {})
        else:
            worlds = self._mundos(entry, self.N_WORLDS * 2 if fondo else None)
            res = self.pool.search(worlds, K=K, Kopp=K, seeds=SEEDS, extra_ours=extras, mega_policy="free")
        ours, col = res["ours"], res["col"]
        bad = set(res.get("bad_rows", []))
        mine = next((i for i, o in enumerate(ours) if o["choice"] == choice), None)
        if mine is None or mine in bad:
            raise ValueError("Esa combinación no es legal en esta posición")
        v = self._valorar(state, worlds, extras, K, res, mine, V.ACEPTABLE, eg_cache)
        q, valid, best, la, loss = v["q"], v["valid"], v["best"], v["la"], v["loss"]
        verdict, tone, pts, prudent = v["verdict"], v["tone"], v["pts"], v["prudent"]
        riesgo, mas_valor = v.get("riesgo"), None
        if riesgo and riesgo["franja"] in ("arriesgada", "fallo") and riesgo["segura"] != best:
            mas_valor, best = ours[best]["label"], riesgo["segura"]     # v65: se recomienda la segura
        fallo_riesgo = bool(riesgo and riesgo["franja"] == "fallo")
        dudosa = False
        un_turno = {"verdict": verdict, "tone": tone, "best": ours[best]["label"], "loss": round(loss, 3)}
        dos_turnos = None
        # (la comprobación a dos turnos es para los errores por valor: un fallo por riesgo no se rebaja a «Dudosa»)
        if (fondo or (tone == "bad" and not prudent and not fallo_riesgo)) and not la:   # antes de llamarlo error, se repite el cálculo
            try:
                previo = None
                if pre and pre.get("event2"):
                    pre["event2"].wait(timeout=90)
                    previo = pre.get("raw2t")
                v2 = self._opinion_2t(worlds, res, q, mine, extras, K, SEEDS, V.ACEPTABLE, previo=previo,
                                      top=4 if fondo else None)
                if v2:
                    dos_turnos = {"verdict": v2["verdict"], "tone": v2["tone"], "best": ours[v2["best"]]["label"],
                                  "loss": round(v2["loss"], 3)}
                    if tone == "bad" and not prudent and not fallo_riesgo:
                        verdict, tone, pts, dudosa = V.confirmar((verdict, tone, pts, prudent),
                                                                 (v2["verdict"], v2["tone"], v2["pts"], v2["prudent"]))
            except Exception as e:
                print("segunda opinión:", e)
        order = sorted(range(len(col)), key=lambda j: -col[j])
        replies = [j for j in order if col[j] >= 0.05][:4] or order[:1]
        rep = [{"choice": res["theirs"][j]["choice"], "w": col[j]} for j in replies]
        with self.lock:
            # el turno se reproduce con el equipo real del rival (en modo realista, alguna respuesta
            # pensada para un mundo posible puede no existir: se usa la siguiente más probable)
            sim, jbest = None, order[0]
            for j in order[:6]:
                sim = self.pool.main.call("simulate", state=state, ours=choice, theirs=res["theirs"][j]["choice"])
                if sim.get("ok"):
                    jbest = j
                    break
            move_info = self._move_info(sim)
            out_mine = self.pool.main.call("outcome", state=state, ours=choice, theirs=rep, seeds=out_seeds)
            out_best = None if best == mine else \
                self.pool.main.call("outcome", state=state, ours=ours[best]["choice"], theirs=rep, seeds=out_seeds)
        try:
            why = explain_position(v["exp_res"], v["q_exp"], mine, best, out_mine, out_best)
        except Exception as e:  # una explicación fallida no debe tumbar el ejercicio
            why = [f"(No pude generar la explicación: {e})"]
        if la:
            why = explain_endgame(ours, q, la, mine, v["best1"], best, self._endgame_lines(state, res, la, mine, best)) + why
        if prudent:
            why.insert(0, self._prudent_line(loss))
        try:
            resumen = resumen_posicion(ours, q, mine, best, tone, out_mine, out_best, la=la, prudente=prudent, dudosa=dudosa)
        except Exception:
            resumen = why[:2]
        if not otra_vez:
            self._log(entry["pos"]["kind"], entry["rival"], label, ours[best]["label"], pts, loss, secs)
        try:
            cats = classify(ours[mine]["label"], ours[best]["label"], tone == "good" or prudent or dudosa, out_mine, out_best)
        except Exception:
            cats = []
        if not entry.get("cats_done") and not otra_vez:
            entry["cats_done"] = True
            self.debil.record("repaso" if entry.get("review_id") else "ejercicio", entry["pos"]["kind"], cats)
        rating = None
        if not entry.get("review_id") and not entry.get("rated") and not prudent and not dudosa and not otra_vez:
            entry["rated"] = True
            diff = entry.get("difficulty") or difficulty_from(q, [o.get("prior", 0) for o in ours], valid)
            rating = self.rating.update("tactico", diff, pts, sin_bajar=bool(riesgo and riesgo["franja"] == "arriesgada"))
        review = None if otra_vez else self._after_eval(entry, "good" if prudent or dudosa else tone, label, ours[best]["label"], loss,
                                                       {"tipo": entry["pos"]["kind"], "pos": entry["pos"]})
        core = self._core_matrix(v["exp_res"], mine, best)
        if not otra_vez:
            entry["ultima"] = {"choice": choice, "label": label, "best_choice": ours[best]["choice"], "best": ours[best]["label"],
                               "verdict": verdict, "tone": tone, "loss": round(loss, 3), "cats": cats}
        return {"core": core, "verdict": verdict, "tone": tone, "points": pts, "loss": round(loss, 3), "seconds": round(secs),
                "options": v["options"], "expected": v["expected"], "probable": v.get("probable"), "reply": res["theirs"][jbest]["label"],
                "events": (sim or {}).get("events", []), "moveInfo": move_info, "value": round(res["value"], 3), "why": why, "resumen": resumen,
                "realistic": bool(entry.get("realistic")), "review": review, "experiencia": v["experiencia"],
                "endgame": bool(la), "value2": round(la["value"], 3) if la else None,
                "rating": rating, "critical": entry.get("critical"), "cats": cats, "focus": entry.get("focus"),
                "prudente": prudent, "dudosa": dudosa, "un_turno": un_turno, "dos_turnos": dos_turnos,
                "riesgo": self._riesgo_out(worlds, res, mine, riesgo), "masValor": mas_valor}

    def _move_info(self, sim) -> Dict[str, Any]:
        """Tipo y categoría de los movimientos del turno simulado (para animarlos). Llamar con self.lock tomado."""
        nombres = sorted({e[2] for e in (sim or {}).get("events", []) if e and e[0] == "move" and len(e) > 2})
        if not nombres:
            return {}
        try:
            return self.pool.main.call("move_info", names=nombres) or {}
        except Exception:
            return {}

    # ------------------------------------------------------------------ veredicto prudente
    def _move_kind(self, mid: str) -> Optional[str]:
        cache = self.__dict__.setdefault("_mk_cache", {})
        if mid not in cache:
            try:
                with self.lock:
                    cache.update(self.pool.main.call("move_kinds", ids=[mid]) or {})
            except Exception:
                cache[mid] = None
        return cache.get(mid)

    def _slot_kinds(self, choice: str) -> List[str]:
        """Por ranura: 'plan' (cambiar, movimiento de estado o de control de velocidad), 'ataque' o 'nada'."""
        return V.tipos_por_ranura(choice, lambda mid: self._move_kind(mid) == "Status", PLAN_DMG)

    def _plan_vs_attack(self, mine_choice: str, best_choice: str) -> bool:
        """¿Hay una ranura en la que tú hiciste una jugada de plan y la app prefería atacar?"""
        try:
            a, b = self._slot_kinds(mine_choice), self._slot_kinds(best_choice)
        except Exception:
            return False
        return any(x == "plan" and y == "ataque" for x, y in zip(a, b))

    @staticmethod
    def _prudent_line(loss: float) -> str:
        return ("**Discutible, no error.** Tu jugada prepara el turno siguiente (proteger, cambiar, estado, velocidad…) y el "
                "cálculo, que mira un solo turno, la ve algo peor. Con jugadores de 1500+ este tipo de desacuerdo casi nunca "
                "era un error, así que no cuenta como fallo ni baja tu rating.")

    def _log(self, tipo, rival, eleccion, mejor, pts, loss, secs) -> None:
        with open(self.logs / "ejercicios.csv", "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if f.tell() == 0:
                w.writerow(["fecha", "tipo", "rival", "eleccion", "mejor", "puntos", "perdida", "segundos"])
            w.writerow([time.strftime("%Y-%m-%d %H:%M"), tipo, rival, eleccion, mejor, pts, round(loss, 3), round(secs)])

    # ------------------------------------------------------------------ repaso de errores
    def _after_eval(self, entry, tone, mine_label, best_label, loss, payload) -> Optional[Dict[str, Any]]:
        """Guarda los errores para repasarlos y actualiza el repaso si este ejercicio era uno."""
        rid = entry.get("review_id")
        if rid:
            if entry.get("review_done"):
                return None
            entry["review_done"] = True
            return self.repaso.update(rid, tone == "good", mine_label, loss)
        if tone != "good":
            item = {"tipo": payload["tipo"], "my_team": entry["my_team"], "rival_file": entry["rival_file"],
                    "rival": entry["rival"], "realistic": bool(entry.get("realistic")), "ours": entry["ours"],
                    "theirs": entry["theirs"], "eleccion": mine_label, "mejor": best_label, "perdida": round(loss, 3)}
            item.update({k: v for k, v in payload.items() if k != "tipo"})
            entry["repaso_id"] = self.repaso.add(item)
            return {"guardado": True}
        return None

    def _review_info(self, item) -> Optional[Dict[str, Any]]:
        if not item:
            return None
        return {"fecha": item["creado"][:10], "repasos": item.get("repasos", 0), "adelantado": item.get("_adelantado", False),
                "pendientes": self.repaso.stats()["pendientes"]}

    def review_next(self) -> Dict[str, Any]:
        item = self.repaso.next()
        if not item:
            raise ValueError("No tienes errores guardados todavía. Se guardan solos cuando fallas un ejercicio.")
        if item["tipo"] == "preview":
            return self._start_preview(item["ours"], item["theirs"], item["my_team"], item["rival_file"],
                                       item.get("realistic", False),
                                       setup=item["setup"], vals=item["vals"], review=item, rolls=item.get("rolls"),
                                       ref=item.get("ref"))
        return self._present(item["pos"], item["ours"], item["theirs"], item["my_team"], item["rival_file"],
                             item.get("realistic", False), review=item)

    # ------------------------------------------------------------------ ficha del equipo (general, contra el metajuego)
    FICHA_RIVALES = 30          # equipos del metajuego con los que se mide (v75: antes 12)

    def _plan_dir(self) -> Path:
        d = self.logs / "fichas"
        d.mkdir(exist_ok=True)
        return d

    @staticmethod
    def _ficha_key(team: str) -> str:
        return "equipo_" + re.sub(r"[^A-Za-z0-9_-]+", "_", Path(team).stem)[:80]

    def _ficha_rivales(self, team: str) -> List[str]:
        """v75: los equipos con los que se mide la ficha: los de más peso (recientes y bien clasificados), sin más de 2
        de la misma pareja de Megas, para cubrir más del meta."""
        pesos = self._pesos_meta()
        num = lambda t: int(m.group(1)) if (m := re.match(r"[A-Za-z]+(\d+)_", Path(t["path"]).name)) else 0
        todos = [t for t in self.team_files() if t["path"] != team and t["grupo"] != "mios"]
        todos.sort(key=lambda t: (-pesos.get(t["path"], 1.0), -num(t)))
        por_pareja: Dict[str, int] = {}
        out: List[str] = []
        for t in todos:
            pareja = re.sub(r"\s*\(\d+\)$", "", t.get("name") or "")
            if por_pareja.get(pareja, 0) >= 2:
                continue
            por_pareja[pareja] = por_pareja.get(pareja, 0) + 1
            out.append(t["path"])
            if len(out) >= self.FICHA_RIVALES:
                break
        return out

    def _frecuencias_meta(self) -> Dict[str, float]:
        """Fracción (pesada, v75) de equipos de la regulación que llevan cada especie (forma base, sin Mega)."""
        cuenta: Dict[str, float] = {}
        total = 0.0
        pesos = self._pesos_meta()
        for t in self.team_files():
            if t["grupo"] == "mios":
                continue
            meta = self._meta_de_equipo(ROOT / t["path"])
            pokemon = (meta or {}).get("pokemon") or []
            if not pokemon:
                continue
            w = pesos.get(t["path"], 1.0)
            total += w
            for p in {re.sub(r"-Mega(-[XYZ])?$", "", x) for x in pokemon}:
                cuenta[p] = cuenta.get(p, 0.0) + w
        return {k: v / total for k, v in cuenta.items()} if total else {}

    def rivales_con(self, especie: str) -> Dict[str, Any]:
        """Equipos de la regulación que llevan esa especie (forma base, con o sin Mega)."""
        base = re.sub(r"-Mega(-[XYZ])?$", "", (especie or "").strip())
        out = []
        for t in self.team_files():
            if t["grupo"] == "mios":
                continue
            f = ROOT / t["path"]
            m = re.match(r"^([A-Z]{1,3}\d{1,5})_", f.name)
            meta = self.nombres.meta_de(f.parent).get(m.group(1)) if m else None
            if any(re.sub(r"-Mega(-[XYZ])?$", "", p) == base for p in (meta or {}).get("pokemon") or []):
                out.append(t["path"])
        return {"especie": base, "equipos": out}

    def ficha_start(self, team: str, refresh: bool = False, solo_cache: bool = False) -> Dict[str, Any]:
        if not team:
            raise ValueError("Elige tu equipo en «Mi equipo»")
        key = self._ficha_key(team)
        f = self._plan_dir() / f"{key}.json"
        if f.exists() and not refresh:
            ficha = json.loads(f.read_text(encoding="utf-8"))
            if ficha.get("v", 0) < self.FICHA_V and not solo_cache:
                refresh = True       # v71: fichas de antes sin leads explicados ni tabla de amenazas: se rehace
            elif ficha.get("metaN") is not None and ficha["metaN"] != self._n_meta() and not solo_cache:
                refresh = True       # v72: hay equipos nuevos (o menos) en la regulación: se mide otra vez
        if f.exists() and not refresh:
            ficha = json.loads(f.read_text(encoding="utf-8"))
            if ficha.get("cards") and any("sp" not in c for c in ficha["cards"]):
                # v63: las fichas de antes no traían los SP de cada estadística; la hoja se rehace (es instantáneo)
                # (sin esperar: si el motor está ocupado, se sirve la de antes y se rehace otra vez)
                ours = self._read_team(team)          # (pide el bloqueo por su cuenta: fuera)
                if self.lock.acquire(timeout=3):
                    try:
                        ficha["cards"] = self.pool.main.call("sheet", team=ours, mine=True)
                        f.write_text(json.dumps(ficha, ensure_ascii=False), encoding="utf-8")
                    except Exception:
                        pass
                    finally:
                        self.lock.release()
            return {"ready": True, "ficha": ficha}
        if solo_cache:
            return {"ready": False, "ninguna": True}
        for pid, e in list(self.positions.items()):
            if e.get("kind") == "ficha" and e.get("key") == key and not e["event"].is_set():
                return {"ready": False, "id": pid, "total": e["total"]}
        ours = self._read_team(team)
        rivales = [(r, self._read_team(r)) for r in self._ficha_rivales(team)]
        setups = []
        with self.lock:
            for r, theirs in rivales:
                guess = self.pool.main.call("guess_team", team=theirs)
                setups.append(self.pool.main.call("preview_setup", ours=ours, theirs=guess))
        tasks = []
        for j, st in enumerate(setups):
            leads = sorted(st["rivalLeads"], key=lambda x: -x["p"])[:2]
            for r in leads:
                for p in st["myPairs"]:
                    tasks.append((j, _k(p["pair"]), _k(r["pair"]), p["order"], r["order"]))
        pesos = self._pesos_meta()
        entry = {"kind": "ficha", "key": key, "team": team, "ours": ours, "setups": setups, "vals": {}, "done": 0,
                 "pesos": [pesos.get(r, 1.0) for r, _ in rivales],
                 "total": len(tasks) or 1, "event": threading.Event(), "error": None, "t0": time.time()}
        pid = self._register(entry)
        threading.Thread(target=self._compute_ficha, args=(entry, tasks), daemon=True).start()
        return {"ready": False, "id": pid, "total": entry["total"]}

    def _compute_ficha(self, entry: Dict[str, Any], tasks) -> None:
        engines = self.pool.engines
        n = len(engines)

        def work(eng, chunk):
            for j, mk, rk, mo, ro in chunk:
                st = entry["setups"][j]
                v = eng.call("lead_value", ours=st["sets"]["ours"], theirs=st["sets"]["theirs"], oursOrder=mo, theirsOrder=ro,
                             K=6, Kopp=6, seeds=4)      # v75: antes 2
                entry["vals"][(j, mk, rk)] = v["value"]
                entry["done"] += 1
        try:
            futs = [self.pool.exec.submit(work, engines[i], tasks[i::n]) for i in range(n)]
            for fu in futs:
                fu.result()
            entry["ficha"] = self._build_ficha_equipo(entry)
        except Exception as e:
            entry["error"] = str(e).splitlines()[0][:300]
        finally:
            entry["event"].set()

    def ficha_progress(self, pid: str) -> Dict[str, Any]:
        e = self.positions.get(pid)
        if not e or e.get("kind") != "ficha":
            return {"error": "Ficha caducada; vuelve a crearla"}
        if not e["event"].is_set():
            return {"ready": False, "done": e["done"], "total": e["total"]}
        if e.get("error"):
            return {"error": f"No pude montar la ficha: {e['error']}"}
        return {"ready": True, "ficha": e["ficha"]}

    FICHA_V = 75        # (75: 30 rivales pesados, más simulaciones, variantes · 74: rango de daño de los KO · 73: amenazas con el set más usado · 72: «contra qué» de los leads con los más usados) · v71: 6 leads explicados, tabla de amenazas, velocidades como en Consulta

    # herramientas de lead que se nombran en «Por qué» (movimiento o habilidad → texto)
    LEAD_HERR = {"Fake Out": "Fake Out", "Tailwind": "Viento Afín", "Trick Room": "Espacio Raro", "Icy Wind": "Viento Hielo",
                 "Electroweb": "Electrotela", "Follow Me": "Señuelo", "Rage Powder": "Polvo Ira", "Spore": "Espora",
                 "Sleep Powder": "Somnífero", "Will-O-Wisp": "Fuego Fatuo", "Thunder Wave": "Onda Trueno",
                 "Parting Shot": "Última Palabra", "Helping Hand": "Mano Amiga", "Wide Guard": "Vasta Guardia",
                 "Snarl": "Alarido", "Taunt": "Mofa", "Encore": "Otra Vez", "Haze": "Niebla"}
    LEAD_HAB = {"Intimidate": "Intimidación", "Drought": "Sequía", "Drizzle": "Llovizna", "Sand Stream": "Chorro Arena",
                "Snow Warning": "Nevada", "Prankster": "Bromista", "Psychic Surge": "Psicogénesis",
                "Grassy Surge": "Herbogénesis", "Electric Surge": "Electrogénesis", "Misty Surge": "Nebulogénesis"}

    def _explica_lead(self, mk, setups, vals, cards, freq=None) -> Dict[str, Any]:
        """Por qué es bueno un lead y contra qué: herramientas, KO y velocidad contra los leads rivales probables,
        y los Pokémon de lead rivales contra los que mejor y peor sale (media del turno 1 simulado)."""
        mine = [int(i) for i in mk.split("-")]
        herr = []
        for i in mine:
            c = cards[i] if i < len(cards) else {}
            for m in c.get("moves") or []:
                t = self.LEAD_HERR.get(m.get("name"))
                if t:
                    herr.append(f"{t} ({c.get('name')})")
            t = self.LEAD_HAB.get(c.get("ability") or "")
            if t:
                herr.append(f"{t} ({c.get('name')})")
        ko = rap = peligro = peso = 0.0
        for j, st in enumerate(setups):
            T, Th = st["table"], st["theirs"]
            leads = sorted(st["rivalLeads"], key=lambda x: -x["p"])[:2]
            ptot = sum(r["p"] for r in leads) or 1
            for r in leads:
                w = r["p"] / ptot
                for f in r["pair"]:
                    peso += w
                    ko += w * any(T["off"][i][f] >= 1 for i in mine)
                    rap += w * all(T["spd"][i][f] > 0 for i in mine)
                    peligro += w * any(T["thr"][i][f] >= 1 for i in mine)
        frac = lambda x: round(10 * x / peso) if peso else 0
        por_que = []
        if herr:
            por_que.append("Lleva " + ", ".join(list(dict.fromkeys(herr))[:3]) + ".")
        por_que.append(f"Deja KO de un golpe a {frac(ko)} de cada 10 Pokémon de lead rivales"
                       f" y es más rápido que {frac(rap)} de cada 10.")
        if frac(peligro) >= 4:
            por_que.append(f"Ojo: {frac(peligro)} de cada 10 le pueden dejar KO a uno de los dos.")
        # v71: contra qué, con los Pokémon que más se usan (5 % de los equipos o más): por cada uno que sale en estos
        # equipos, cuánto le quita tu pareja, cuánto le quita él a tu pareja y quién es más rápido (media de sus sets)
        freq = freq if freq is not None else {}
        duelo: Dict[str, List[float]] = {}
        for st in setups:
            T, Th = st["table"], st["theirs"]
            for f in range(len(Th)):
                nombre = re.sub(r"-Mega(-[XYZ])?$", "", Th[f].get("baseSpecies") or Th[f]["name"])
                if freq and freq.get(nombre, 0) < 0.05:
                    continue
                a = max(min(T["off"][i][f], 1.2) for i in mine)
                d = max(min(T["thr"][i][f], 1.2) for i in mine)
                sp = sum(1 for i in mine if T["spd"][i][f] > 0) / len(mine)
                duelo.setdefault(nombre, []).append(a - d + 0.25 * (sp - 0.5))
        medias = sorted(((sum(v) / len(v), n) for n, v in duelo.items()), reverse=True)
        bien = [n for m, n in medias if m > 0.15][:6]
        mal = [n for m, n in reversed(medias) if m < -0.15][:6]
        return {"porQue": por_que, "bien": bien, "mal": mal}

    def _build_ficha_equipo(self, e) -> Dict[str, Any]:
        setups, vals = e["setups"], e["vals"]
        O = setups[0]["ours"]
        nm = lambda k: " + ".join(O[int(i)]["name"] for i in k.split("-"))
        with self.lock:
            cards = self.pool.main.call("sheet", team=e["ours"], mine=True)
        # leads: valor medio del turno 1 contra los leads más probables de cada equipo (v75: pesado por el equipo rival)
        pesos_r = e.get("pesos") or [1.0] * len(setups)
        por_par: Dict[str, List[float]] = {}
        pw: Dict[str, List[float]] = {}
        atras: Dict[str, Dict[tuple, int]] = {}
        for j, st in enumerate(setups):
            leads = sorted(st["rivalLeads"], key=lambda x: -x["p"])[:2]
            ptot = sum(r["p"] for r in leads) or 1
            for p in st["myPairs"]:
                mk = _k(p["pair"])
                v = sum(r["p"] * vals.get((j, mk, _k(r["pair"])), 0.0) for r in leads) / ptot
                por_par.setdefault(mk, []).append(v)
                pw.setdefault(mk, []).append(pesos_r[j] if j < len(pesos_r) else 1.0)
                bk = tuple(p["order"][2:])
                atras.setdefault(mk, {})[bk] = atras.setdefault(mk, {}).get(bk, 0) + 1
        freq = self._frecuencias_meta()
        leads_out = []
        media = lambda mk: sum(v * w for v, w in zip(por_par[mk], pw[mk])) / (sum(pw[mk]) or 1)
        for mk, vs in sorted(por_par.items(), key=lambda kv: -media(kv[0]))[:6]:
            bk = max(atras[mk], key=atras[mk].get)
            leads_out.append({"label": nm(mk), "pair": [int(i) for i in mk.split("-")],
                              "back": " y ".join(O[i]["name"] for i in bk), "buenos": sum(1 for v in vs if v > 0),
                              "total": len(vs), "q": round(media(mk), 3),
                              **self._explica_lead(mk, setups, vals, cards, freq)})
        # amenazas: Pokémon frecuentes del metajuego que pegan fuerte a varios de los tuyos (v71: con el daño a cada uno)
        amen: Dict[str, Dict[str, Any]] = {}
        for st in setups:
            T, Th = st["table"], st["theirs"]
            tm = T.get("tmoves") or [[None] * len(Th)] * len(O)
            for f_ in range(len(Th)):
                base = re.sub(r"-Mega(-[XYZ])?$", "", Th[f_].get("baseSpecies") or Th[f_]["name"])
                hits = sum(1 for i in range(len(O)) if T["thr"][i][f_] >= 0.5)
                m = max(range(len(O)), key=lambda i: T["thr"][i][f_])
                a = max(range(len(O)), key=lambda i: T["off"][i][f_])
                cand = {"foe": Th[f_]["name"], "base": base, "hits": hits,
                        "move": tm[m][f_], "target": O[m]["name"],
                        "dmg": round(100 * min(T["thr"][m][f_], 1.2)),
                        "dmg6": [round(100 * min(T["thr"][i][f_], 1.2)) for i in range(len(O))],
                        "mov6": [tm[i][f_] for i in range(len(O))],
                        "answer": {"mon": O[a]["name"], "move": T["moves"][a][f_] if T.get("moves") else None,
                                   "pct": round(100 * min(T["off"][a][f_], 1.2))}}
                old = amen.get(base)
                if not old or (cand["hits"], cand["dmg"]) > (old["hits"], old["dmg"]):
                    amen[base] = cand
        for x in amen.values():
            x["meta"] = round(100 * freq.get(x["base"], 0))
        amenazas = sorted((x for x in amen.values() if x["hits"] >= 2),
                          key=lambda x: -(max(x["meta"], 3) * x["hits"]))[:8]
        # v71: los números de cada casilla, con su set más usado y de 0 a 32 SP (como al pulsarla o al buscar): antes
        # salía el set más fuerte de los 12 equipos medidos y casi todo parecía KO a un Pokémon frágil
        for k, x in enumerate(amenazas):
            try:
                amenazas[k] = {**self.amenaza_de(e["team"], x["base"]), "foe": x["foe"]}
            except Exception:
                pass
        f = self._plan_dir() / f"{e['key']}.json"
        notes = ""
        if f.exists():
            try:
                notes = json.loads(f.read_text(encoding="utf-8")).get("notes", "")
            except Exception:
                pass
        ficha = {"v": self.FICHA_V, "metaN": self._n_meta(), "key": e["key"], "team": e["team"], "teamName": self.nombre_equipo(e["team"]),
                 "fecha": time.strftime("%Y-%m-%d %H:%M"), "rivales": len(setups), "cards": cards,
                 "leads": leads_out, "amenazas": amenazas, "notes": notes}
        f.write_text(json.dumps(ficha, ensure_ascii=False), encoding="utf-8")
        return ficha

    def amenaza_de(self, team: str, especie: str) -> Dict[str, Any]:
        """v71: «Cuidado con → Buscar»: lo que le hace ese Pokémon a cada uno de los tuyos con su mejor ataque, y tu mejor
        respuesta (lo que más le quita uno de los tuyos). v75: de sus sets comunes, el más peligroso para tu equipo."""
        m = self._sets_meta().get(self._base(especie or ""))
        if not m:
            raise ValueError("No encuentro ese Pokémon en los equipos de la regulación")
        ours = self._read_team(team)
        variantes = m.get("variantes") or [{"set": m["set"], "parte": 1.0}]
        best = None
        for v in variantes:
            try:
                r = self._amenaza_set(ours, v["set"])
            except Exception:
                continue          # un set que el motor no entiende no rompe la ficha
            if best is None or (r["hits"], sum(r["dmg6"])) > (best["hits"], sum(best["dmg6"])):
                best = {**r, "_item": v.get("etiqueta") or r["_item"]}
        if best is None:
            raise ValueError("No pude calcular ese Pokémon")
        best = {**best, "foe": self._base(especie), "meta": m["pct"]}
        if len(variantes) > 1:
            best["variante"] = best.pop("_item") or "sin objeto"
        else:
            best.pop("_item", None)
        return best

    def _amenaza_set(self, ours: List[Dict[str, Any]], foe: Dict[str, Any]) -> Dict[str, Any]:
        mejor = lambda r: max((x for x in r.get("moves") or [] if x.get("max") is not None), key=lambda x: x["max"], default=None)
        dmg6, min6, max6, ko6, mov6, acc6 = [], [], [], [], [], []
        ans = None
        with self.lock:
            for i, st in enumerate(ours):
                r = self.pool.main.call("calc_rango", attacker=foe, defender=st, atkVar=True, defVar=False, atkMega=True,
                                        defMega=True, weather="auto", intim=False, helpingHand=False, spread=None)
                b = mejor(r)
                dmg6.append(round(min(b["max"], 120)) if b else 0)
                min6.append(round(b["min"]) if b else 0)
                max6.append(round(b["max"]) if b else 0)
                ko6.append(b.get("ko1") if b else "no")
                mov6.append(b["name"] if b else None)
                acc6.append(b.get("acc") if b else None)
                r2 = self.pool.main.call("calc_rango", attacker=st, defender=foe, atkVar=False, defVar=True, atkMega=True,
                                         defMega=True, weather="auto", intim=False, helpingHand=False, spread=None)
                b2 = mejor(r2)
                if b2 and (not ans or b2["max"] > ans["pct"]):
                    ans = {"mon": st.get("species") or st.get("name"), "move": b2["name"], "pct": round(min(b2["max"], 120))}
        return {"dmg6": dmg6, "min6": min6, "max6": max6, "ko6": ko6, "mov6": mov6, "acc6": acc6, "_item": foe.get("item") or "",
                "answer": ans or {"mon": "—", "move": None, "pct": 0}, "hits": sum(1 for x in dmg6 if x >= 50)}

    def team_texto(self, rel: str) -> Dict[str, Any]:
        """v71: el equipo en texto de Showdown (para copiarlo)."""
        rel = str(rel or "").replace("\\", "/")
        if rel not in {t["path"] for t in self.team_files()}:
            raise ValueError("equipo desconocido")
        return {"texto": (ROOT / rel).read_text(encoding="utf-8").strip() + "\n"}

    def equipos_meta(self) -> Dict[str, Any]:
        """v71: los equipos descargados de la regulación, agrupados por su pareja de Megas (lo que da nombre al equipo),
        para añadir uno como tuyo."""
        grupos: Dict[str, Dict[str, Any]] = {}
        for t in self.team_files():
            if t["grupo"] == "mios":
                continue
            try:
                esp = App._especies((ROOT / t["path"]).read_text(encoding="utf-8"))
            except Exception:
                continue
            nombre = re.sub(r"\s*\(\d+\)$", "", t["name"])
            g = grupos.setdefault(nombre, {"nombre": nombre, "equipos": []})
            g["equipos"].append({"path": t["path"], "name": t["name"], "info": t.get("info") or "", "grupo": t["grupo"],
                                 "pokemon": esp})
        out = sorted(grupos.values(), key=lambda g: (-len(g["equipos"]), g["nombre"].lower()))
        for g in out:
            g["equipos"].sort(key=lambda e: (e["grupo"] != "torneo", e["name"]))
        return {"grupos": out, "total": sum(len(g["equipos"]) for g in out)}

    def add_team_meta(self, rel: str) -> Dict[str, Any]:
        rel = str(rel or "").replace("\\", "/")
        t = next((x for x in self.team_files() if x["path"] == rel and x["grupo"] != "mios"), None)
        if not t:
            raise ValueError("No encuentro ese equipo")
        return self.add_team((ROOT / rel).read_text(encoding="utf-8"), re.sub(r"\s*\(\d+\)$", "", t["name"]))

    def ficha_notes(self, key: str, notes: str) -> Dict[str, Any]:
        f = self._plan_dir() / f"{re.sub(r'[^A-Za-z0-9_-]+', '_', key)}.json"
        if not f.exists():
            raise ValueError("No encuentro esa ficha")
        data = json.loads(f.read_text(encoding="utf-8"))
        data["notes"] = notes[:20000]
        f.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return {"ok": True}

    def team_sheet(self, team: str) -> Dict[str, Any]:
        """La hoja del equipo (objeto, habilidad, naturaleza, movimientos y stats) para la hoja del torneo."""
        ours = self._read_team(team)
        with self.lock:
            return {"cards": self.pool.main.call("sheet", team=ours, mine=True), "name": self.nombre_equipo(team)}

    # ------------------------------------------------------------------ análisis de partidas reales
    @staticmethod
    def _replay_text(source: str) -> str:
        """Acepta un enlace de replay.pokemonshowdown.com, el log pegado o el HTML de una repetición."""
        src = (source or "").strip()
        if src.startswith("http"):
            u = urlparse(src)
            if "pokemonshowdown.com" not in u.netloc:
                raise ValueError("Sólo puedo descargar repeticiones de replay.pokemonshowdown.com; si no, pega el log o el archivo")
            path = re.sub(r"\.(json|log)$", "", u.path.rstrip("/"))
            url = f"https://replay.pokemonshowdown.com{path}.json"
            if "?" in src and "p" in parse_qs(u.query):       # repeticiones privadas: ...?p=contraseña
                url = f"https://replay.pokemonshowdown.com{path}-{parse_qs(u.query)['p'][0]}pw.json"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (RooBot)"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    data = json.loads(r.read().decode("utf-8"))
            except Exception as e:
                raise ValueError(f"No pude descargar la repetición ({e}). Comprueba el enlace o pega el log.")
            return data.get("log") or ""
        if "|" not in src:
            raise ValueError("Pega el enlace de la repetición, su log (líneas que empiezan por |) o el archivo .html descargado")
        return src

    def _view(self, state: Dict[str, Any]) -> Dict[str, Any]:
        with self.lock:
            view = self.pool.main.call("describe", state=state)
        unseen = {p["set"]["species"] for p in state["sides"][1]["pokemon"] if not p.get("revealed", True)}
        view["sides"][1]["pokemon"] = [m for m in view["sides"][1]["pokemon"]
                                       if not any(m["name"] == u or m["baseSpecies"] == u or u.startswith(m["baseSpecies"] + "-") for u in unseen)]
        return view

    def replay_start(self, source: str, my_team: str, side: str = "") -> Dict[str, Any]:
        log = self._replay_text(source)
        ours = self._read_team(my_team) if my_team else []
        with self.lock:
            parsed = self.pool.main.call("replay_parse", log=log, ourTeam=ours, side=side or None)
        if not parsed["decisions"]:
            raise ValueError("No encuentro turnos en esa repetición")
        return self._start_analysis(parsed, my_team)

    def _start_analysis(self, parsed, my_team: str) -> Dict[str, Any]:
        """Analiza en segundo plano cada decisión de una repetición (cancela el análisis anterior)."""
        for e in self.positions.values():
            if e.get("kind") == "replay":
                e["cancel"] = True
        with self.lock:
            sheet_ours = self.pool.main.call("sheet", team=parsed["sheets"]["ours"], mine=True)
            sheet_theirs = self.pool.main.call("sheet", team=parsed["sheets"]["theirs"])
        entry = {"kind": "replay", "parsed": parsed, "sheet_cards": {"ours": sheet_ours, "theirs": sheet_theirs}, "turns": [None] * len(parsed["decisions"]), "done": 0,
                 "total": len(parsed["decisions"]), "cancel": False, "error": None, "my_team": my_team,
                 "event": threading.Event(), "t0": time.time()}
        rid = self._register(entry)
        threading.Thread(target=self._analyze_replay, args=(entry,), daemon=True).start()
        won = parsed.get("winner")
        return {"id": rid, "players": parsed["players"], "side": parsed["side"], "ourName": parsed["ourName"],
                "oppName": parsed["oppName"], "winner": won, "won": won == parsed["ourName"] if won else None,
                "usedOurFile": parsed["usedOurFile"], "openSheets": parsed["openSheets"],
                "total": entry["total"], "format": parsed["format"], "sheets": entry["sheet_cards"],
                "turns": [{"turn": d["turn"], "label": d["label"], "known": d["known"], "reason": d["reason"]} for d in parsed["decisions"]]}

    def _analyze_turn(self, parsed, d, fija: bool = False) -> Dict[str, Any]:
        state = d["state"]
        sheet = parsed["sheets"]["theirs"]
        K, seeds, nw = 8, 16, 4
        with self.lock:
            wseed = (zlib.crc32(json.dumps(state, sort_keys=True).encode()) % 10 ** 6 + 1) if fija or os.environ.get("ROOBOT_SEMILLA_FIJA") \
                else random.randint(1, 10 ** 6)
            worlds = self.pool.main.call("realistic_worlds", state=state, sheet=sheet, n=nw, seed=wseed)["worlds"]
        spec = d.get("spec")
        if d.get("choice"):
            spec, base = None, {"choice": d["choice"], "label": d["label"]}
        else:
            acted = [x for x in spec if not x.get("pass")]
            if not acted:
                return {"turn": d["turn"], "skipped": True, "reason": d["reason"] or "No se ve ninguna de tus acciones"}
            with self.lock:
                base = self.pool.main.call("spec_choice", state=worlds[0], spec=spec)
        partial = not d["known"]
        extras, labels = [], {}
        if not base:
            return {"turn": d["turn"], "skipped": True, "reason": "No pude reproducir tu jugada en esa posición"}
        if partial:
            # no se ve qué eligió uno de tus Pokémon: se completa con sus opciones y se queda la mejor
            slot = next(i for i, x in enumerate(spec) if x.get("pass"))
            view = self._view(worlds[0])
            known_parts = base["choice"].split(", ")
            known_labels = base["label"].split(" | ")
            opts = [o for o in view["options"][slot] if o["kind"] in ("move", "switch")][:7]
            for o in opts:
                parts = list(known_parts)
                labs = list(known_labels)
                parts[slot] = o["choice"]
                labs[slot] = o["label"]
                extras.append({"choice": ", ".join(parts), "label": " | ".join(labs)})
        else:
            extras = [{"choice": base["choice"], "label": base["label"]}]
        res = self.pool.search(worlds, K=K, Kopp=K, seeds=seeds, extra_ours=extras, mega_policy="free")
        ours, M, col = res["ours"], res["matrix"], res["col"]
        bad = set(res.get("bad_rows", []))
        q = [sum(M[i][j] * col[j] for j in range(len(col))) for i in range(len(M))]
        mine_rows = [i for i, o in enumerate(ours) if o["choice"] in {x["choice"] for x in extras} and i not in bad]
        if not mine_rows:
            return {"turn": d["turn"], "skipped": True, "reason": "Tu jugada no es legal en la posición reconstruida"}
        mine = max(mine_rows, key=lambda i: q[i])
        v = self._valorar(state, worlds, extras, K, res, mine, V.IMPRECISION)
        best, best1, la, loss, lp = v["best"], v["best1"], v["la"], v["loss"], v["lp"]
        verdict, tone, pts, prudent = v["verdict"], v["tone"], v["pts"], v["prudent"]
        riesgo, mas_valor = v.get("riesgo"), None
        if riesgo and riesgo["franja"] in ("arriesgada", "fallo") and riesgo["segura"] != best:
            mas_valor, best = ours[best]["label"], riesgo["segura"]
        fallo_riesgo = bool(riesgo and riesgo["franja"] == "fallo")
        dudosa = False
        if tone == "bad" and not prudent and not la and not fallo_riesgo and not os.environ.get("ROOBOT_SIN_COMPROBAR"):
            # antes de llamarlo error, otra opinión: otros mundos posibles (de su hoja) y otras tiradas
            try:
                if os.environ.get("ROOBOT_COMPROBAR", "2t") == "2t":
                    v2 = self._opinion_2t(worlds, res, q, mine, extras, K, seeds, V.IMPRECISION)
                else:                                  # (para comparar: otra tanda con otros mundos)
                    with self.lock:
                        w2 = self.pool.main.call("realistic_worlds", state=state, sheet=sheet, n=nw,
                                                 seed=(wseed * 7919 + 17) % 10 ** 6 + 1)["worlds"]
                    v2 = self._segunda_opinion(state, w2, None, extras, K, seeds, {x["choice"] for x in extras}, V.IMPRECISION)
                if v2:
                    verdict, tone, pts, dudosa = V.confirmar((verdict, tone, pts, prudent),
                                                             (v2["verdict"], v2["tone"], v2["pts"], v2["prudent"]))
            except Exception as e:
                print("segunda opinión:", e)
        order = sorted(range(len(col)), key=lambda j: -col[j])
        reps = [{"choice": res["theirs"][j]["choice"], "w": col[j]} for j in order if col[j] >= 0.05][:4] or \
               [{"choice": res["theirs"][order[0]]["choice"], "w": 1}]
        with self.lock:
            out_mine = self.pool.main.call("outcome", state=worlds[0], ours=ours[mine]["choice"], theirs=reps, seeds=6)
            out_best = None if best == mine else self.pool.main.call("outcome", state=worlds[0], ours=ours[best]["choice"], theirs=reps, seeds=6)
        try:
            why = explain_position(v["exp_res"], v["q_exp"], mine, best, out_mine, out_best)
        except Exception as ex:
            why = [f"(No pude generar la explicación: {ex})"]
        if la:
            why = explain_endgame(ours, q, la, mine, best1, best, self._endgame_lines(state, res, la, mine, best)) + why
        if prudent:
            why.insert(0, self._prudent_line(loss))
        if partial:
            why.insert(0, f"Ojo: {d['reason']}. Para no penalizarte, tu jugada se evalúa con la mejor opción posible para ese Pokémon.")
        try:
            resumen = resumen_posicion(ours, q, mine, best, tone, out_mine, out_best, la=la, prudente=prudent, dudosa=dudosa)
        except Exception:
            resumen = why[:2]
        try:
            cats = classify(ours[mine]["label"], ours[best]["label"], tone == "good" or prudent or dudosa, out_mine, out_best)
        except Exception:
            cats = []
        raw = None
        if os.environ.get("ROOBOT_DUMP"):
            # todo lo necesario para recalcular el veredicto con otras reglas (calibración)
            raw = {"ours": [o["label"] for o in ours], "theirs": [o["label"] for o in res["theirs"]],
                   "M": [[round(v, 4) for v in r] for r in M], "bad": sorted(bad), "mine": mine, "best1": best1,
                   "lp": [round(v, 4) for v in lp] if lp else None, "won": d.get("_won"),
                   "la": ({"rows": la["rows"], "cols": la["cols"], "endgame": True,
                           "sub2": [[round(x, 4) for x in r] for r in la["sub"]]} if la else None)}
        return {"_raw": raw, "experiencia": v["experiencia"], "turn": d["turn"], "skipped": False, "partial": partial, "verdict": verdict, "tone": tone, "points": pts,
                "loss": round(loss, 3), "mine": ours[mine]["label"], "best": ours[best]["label"], "why": why, "resumen": resumen,
                "options": v["options"], "expected": v["expected"], "probable": v.get("probable"), "value": round(res["value"], 3), "realistic": True,
                "endgame": bool(la), "world": worlds[0], "cats": cats, "prudente": prudent, "dudosa": dudosa,
                "riesgo": self._riesgo_out(worlds, res, mine, riesgo), "masValor": mas_valor}

    def _analyze_replay(self, entry) -> None:
        parsed = entry["parsed"]
        try:
            for i, d in enumerate(parsed["decisions"]):
                if entry["cancel"]:
                    return
                try:
                    entry["turns"][i] = self._analyze_turn(parsed, d)
                except Exception as ex:
                    entry["turns"][i] = {"turn": d["turn"], "skipped": True, "reason": f"Error al analizar: {str(ex).splitlines()[0][:200]}"}
                entry["done"] += 1
            self._replay_summary(entry, save=True)
        except Exception as ex:
            entry["error"] = str(ex).splitlines()[0][:300]
        finally:
            entry["event"].set()

    def _replay_summary(self, entry, save: bool = False) -> Dict[str, Any]:
        done = [t for t in entry["turns"] if t and not t.get("skipped")]
        if not done:
            return {}
        prec = round(sum(t["points"] for t in done) / len(done), 1)
        summ = {"precision": prec, "turnos": len(done), "errores": sum(t["tone"] == "bad" for t in done),
                "imprecisiones": sum(t["tone"] == "ok" for t in done), "buenas": sum(t["tone"] == "good" for t in done)}
        worst = max(done, key=lambda t: t["loss"])
        if worst["loss"] >= LOSS_ERROR:
            summ["peor"] = {"turn": worst["turn"], "loss": worst["loss"], "mine": worst["mine"], "best": worst["best"]}
        summ["informe"] = self._informe_partida(done)
        if save and not entry.get("saved"):
            entry["saved"] = True
            parsed = entry["parsed"]
            with open(self.logs / "partidas.csv", "a", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                if f.tell() == 0:
                    w.writerow(["fecha", "rival", "resultado", "precision", "turnos", "errores", "imprecisiones"])
                won = parsed.get("winner")
                w.writerow([time.strftime("%Y-%m-%d %H:%M"), parsed["oppName"],
                            "" if not won else ("victoria" if won == parsed["ourName"] else "derrota"),
                            prec, summ["turnos"], summ["errores"], summ["imprecisiones"]])
            for t in entry["turns"]:
                if t and not t.get("skipped"):
                    self.debil.record("partida", "partida", t.get("cats") or [])
            # los errores pasan a «Repasar mis errores»
            for d, t in zip(parsed["decisions"], entry["turns"]):
                if t and not t.get("skipped") and t["tone"] == "bad":
                    self.repaso.add({"tipo": "partida", "my_team": entry["my_team"], "rival_file": f"{parsed['oppName']}",
                                     "rival": f"{parsed['oppName']}", "realistic": True,
                                     "ours": parsed["sheets"]["ours"], "theirs": parsed["sheets"]["theirs"],
                                     "eleccion": t["mine"], "mejor": t["best"], "perdida": t["loss"],
                                     "pos": {"state": d["state"], "kind": "lead" if d["turn"] == 1 else "medio", "turn": d["turn"],
                                             "preview": parsed["preview"]}})
            summ["guardados"] = summ["errores"]
        return summ

    @staticmethod
    def _informe_partida(done: List[Dict[str, Any]]) -> Dict[str, Any]:
        """v55: el informe de una partida: los errores clave (dónde y qué era mejor), cómo jugaste cada fase
        y en qué tipo de decisión fallas, con un consejo para mejorar."""
        malos = sorted([t for t in done if t["tone"] == "bad"], key=lambda t: -t["loss"])
        flojos = sorted([t for t in done if t["tone"] == "ok"], key=lambda t: -t["loss"])
        clave = []
        for t in (malos + flojos)[:3]:
            linea = (t.get("resumen") or t.get("why") or [""])[0]
            linea = re.sub(r"\*\*|__", "", str(linea))
            if len(linea) > 320:
                linea = linea[:320].rsplit(" ", 1)[0] + "…"
            clave.append({"turn": t["turn"], "tone": t["tone"], "loss": round(t["loss"], 3), "mine": t["mine"], "best": t["best"],
                          "por": linea, "temas": [c["label"] for c in (t.get("cats") or []) if not c.get("ok")]})
        def fase(t):
            return "final" if t.get("endgame") else ("lead" if t["turn"] == 1 else "medio")
        fases = []
        for k, nombre in (("lead", "Turno 1"), ("medio", "Medio juego"), ("final", "Final")):
            ts = [t for t in done if fase(t) == k]
            if ts:
                fases.append({"fase": k, "nombre": nombre, "n": len(ts), "puntos": round(sum(t["points"] for t in ts) / len(ts)),
                              "errores": sum(t["tone"] == "bad" for t in ts)})
        temas: Dict[str, Dict[str, Any]] = {}
        for t in done:
            for c in t.get("cats") or []:
                x = temas.setdefault(c["cat"], {"cat": c["cat"], "label": c["label"], "n": 0, "fallos": 0})
                x["n"] += 1
                x["fallos"] += 0 if c.get("ok") else 1
        temas_l = sorted([x for x in temas.values() if x["fallos"]], key=lambda x: (-x["fallos"], x["n"]))
        mejora = None
        if temas_l:
            x = temas_l[0]
            mejora = {"tema": x["label"], "fallos": x["fallos"], "consejo": consejos.principal(x["cat"])}
        return {"clave": clave, "fases": fases, "temas": temas_l[:4], "mejora": mejora}

    # ------------------------------------------------------------------ tus partidas de Showdown, solas
    ACCES = ("contraste", "daltonico", "legible", "foco", "subrayar")

    def ajustes(self) -> Dict[str, Any]:
        try:
            a = json.loads((self.logs / "ajustes.json").read_text(encoding="utf-8"))
        except Exception:
            a = {}
        a.pop("mandoAB", None)                     # v73: era de la Thor
        a.setdefault("showdown", [])
        a.setdefault("reloj", True)
        a.setdefault("sprites", "animados")        # «animados» (3D de Showdown) o «home» (estáticos de HOME, nítidos)
        a.setdefault("animaciones", True)          # animaciones del combate (aunque el sistema pida reducir movimiento)
        a.setdefault("letra", 1)                   # tamaño de letra: 1, 1.1 o 1.2
        a.setdefault("tamPk", 1)                   # tamaño de los Pokémon en combate: 1, 1.2 o 1.4
        for k in self.ACCES:                       # v60: accesibilidad (contraste, daltónicos, letra legible, foco, enlaces)
            a.setdefault(k, False)
        a.setdefault("fondo", "bg-elite4drake.jpg")   # fondo del combate: uno oficial (sprites.FONDOS) o «vector» (el dibujado)
        return a

    def set_ajustes(self, cambios: Dict[str, Any]) -> Dict[str, Any]:
        a = self.ajustes()
        if "showdown" in cambios:
            nombres = cambios["showdown"]
            if isinstance(nombres, str):
                nombres = re.split(r"[,;]+", nombres)            # los nombres de Showdown pueden llevar espacios
            a["showdown"] = [n.strip()[:20] for n in nombres if n and n.strip()][:5]
        if "reloj" in cambios:
            a["reloj"] = bool(cambios["reloj"])
        if cambios.get("letra") in (1, 1.1, 1.2):
            a["letra"] = cambios["letra"]
        if cambios.get("tamPk") in (1, 1.2, 1.4):
            a["tamPk"] = cambios["tamPk"]
        for k in self.ACCES:
            if k in cambios:
                a[k] = bool(cambios[k])
        if cambios.get("fondo") == "vector" or cambios.get("fondo") in sprites.FONDOS:
            a["fondo"] = cambios["fondo"]
        if "animaciones" in cambios:
            a["animaciones"] = bool(cambios["animaciones"])
        if "equipoPred" in cambios:          # v71: tu equipo predeterminado (el que sale al abrir la app)
            v = str(cambios["equipoPred"] or "")
            if not v or any(t["path"] == v and t["grupo"] == "mios" for t in self.team_files()):
                a["equipoPred"] = v
        if cambios.get("sprites") in ("animados", "home"):
            a["sprites"] = cambios["sprites"]
        (self.logs / "ajustes.json").write_text(json.dumps(a, ensure_ascii=False, indent=1), encoding="utf-8")
        return a

    def _analizadas(self) -> List[str]:
        try:
            return json.loads((self.logs / "partidas_analizadas.json").read_text(encoding="utf-8"))
        except Exception:
            return []

    def _marcar_analizada(self, rid: str, resumen: Dict[str, Any]) -> None:
        with self.lock:
            ids = self._analizadas()
            if rid not in ids:
                ids.append(rid)
                (self.logs / "partidas_analizadas.json").write_text(json.dumps(ids), encoding="utf-8")
            try:
                res = json.loads((self.logs / "partidas_resumen.json").read_text(encoding="utf-8"))
            except Exception:
                res = {}
            res[rid] = resumen
            (self.logs / "partidas_resumen.json").write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")

    def mis_partidas(self, refrescar: bool = False) -> Dict[str, Any]:
        """Tus repeticiones subidas a Showdown de la regulación activa (las de tus usuarios de ajustes).
        Lo que devuelve Showdown se guarda 5 minutos para no preguntarle en cada visita a la portada."""
        users = self.ajustes()["showdown"]
        cache = getattr(self, "_mp_cache", None)
        if cache and not refrescar and cache[0] == tuple(users) and time.time() - cache[1] < 300:
            vistas = set(self._analizadas())
            for p in cache[2]["partidas"]:
                p["analizada"] = p["id"] in vistas
            cache[2]["nuevas"] = sum(1 for p in cache[2]["partidas"] if not p["analizada"])
            return cache[2]
        if not users:
            return {"users": [], "partidas": [], "nuevas": 0}
        vistas, out, fallos = set(self._analizadas()), {}, []
        try:
            resumen = json.loads((self.logs / "partidas_resumen.json").read_text(encoding="utf-8"))
        except Exception:
            resumen = {}
        for u in users:
            for fmt in REG.formatos:
                url = f"https://replay.pokemonshowdown.com/search.json?user={quote(toid(u))}&format={quote(fmt)}"
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (RooBot)"})
                    with urllib.request.urlopen(req, timeout=20) as r:
                        lista = json.loads(r.read().decode("utf-8"))
                except Exception as e:
                    fallos.append(str(e)[:120])
                    continue
                for x in lista if isinstance(lista, list) else []:
                    if x.get("private") or not x.get("id"):
                        continue
                    jug = x.get("players") or ["", ""]
                    yo = 0 if toid(jug[0]) in {toid(v) for v in users} else 1
                    out[x["id"]] = {"id": x["id"], "fecha": time.strftime("%Y-%m-%d %H:%M", time.localtime(x.get("uploadtime", 0))),
                                    "t": x.get("uploadtime", 0), "yo": jug[yo], "rival": jug[1 - yo] if len(jug) > 1 else "",
                                    "lado": f"p{yo + 1}", "rating": x.get("rating") or None, "bo3": "bo3" in x.get("format", ""),
                                    "analizada": x["id"] in vistas, "resumen": resumen.get(x["id"])}
        for p in self._privadas():                  # v54: las privadas que pegaste (Showdown no las enseña en su buscador)
            if p["id"] not in out:
                out[p["id"]] = {**p, "analizada": p["id"] in vistas, "resumen": resumen.get(p["id"])}
        if fallos and not out:
            raise ValueError("No he podido hablar con Showdown. ¿Tienes internet?")
        partidas = sorted(out.values(), key=lambda p: -p["t"])[:200]
        info = self._info_partidas()
        for p in partidas:                          # v54: equipo del rival y quién ganó (del log; se va rellenando solo)
            i = info.get(p["id"]) or {}
            p["equipo"], p["gano"] = i.get("equipo"), i.get("gano")
        self._rellenar_info([p for p in partidas if p["id"] not in info][:80])
        res = {"users": users, "partidas": partidas, "nuevas": sum(1 for p in partidas if not p["analizada"])}
        self._mp_cache = (tuple(users), time.time(), res)
        return res

    # v54: el equipo del rival y quién ganó cada partida, sacados del log y guardados en logs/partidas_info.json
    def _info_partidas(self) -> Dict[str, Any]:
        try:
            return json.loads((self.logs / "partidas_info.json").read_text(encoding="utf-8"))
        except Exception:
            return {}

    @staticmethod
    def _info_de_log(log: str, lado: str, yo: str) -> Dict[str, Any]:
        rival = "p2" if lado == "p1" else "p1"
        equipo = [m.group(1).split(",")[0].strip() for m in re.finditer(r"^\|poke\|" + rival + r"\|([^|\n]+)", log, re.M)]
        w = re.search(r"^\|win\|([^|\n]+)", log, re.M)
        return {"equipo": equipo[:6], "gano": (toid(w.group(1)) == toid(yo)) if w else None}

    def _guardar_info(self, rid: str, datos: Dict[str, Any]) -> None:
        with self.lock:
            info = self._info_partidas()
            info[rid] = datos
            (self.logs / "partidas_info.json").write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
        cache = getattr(self, "_mp_cache", None)
        if cache:
            for x in cache[2]["partidas"]:
                if x["id"] == rid:
                    x["equipo"], x["gano"] = datos.get("equipo"), datos.get("gano")

    def _rellenar_info(self, faltan: List[Dict[str, Any]]) -> None:
        if not faltan or getattr(self, "_info_hilo", None) and self._info_hilo.is_alive():
            return
        def trabajo():
            for p in faltan:
                try:
                    log = self._replay_text("https://replay.pokemonshowdown.com/" + p["id"])
                    self._guardar_info(p["id"], self._info_de_log(log, p.get("lado") or "p1", p.get("yo") or ""))
                except Exception:
                    pass
                time.sleep(0.3)
        self._info_hilo = threading.Thread(target=trabajo, daemon=True)
        self._info_hilo.start()

    # v54: repeticiones privadas (o cualquiera) pegadas a la vez: se sacan los enlaces del texto y se analizan seguidas
    _ID_REPLAY = re.compile(r"(?:replay\.pokemonshowdown\.com/)?\b((?:gen\d+[a-z0-9]+)-\d{5,})(-[a-z0-9]+pw)?(?:\?p=([a-z0-9]+))?", re.I)

    @classmethod
    def ids_de_texto(cls, texto: str) -> List[str]:
        """Los ids de repetición que hay en un texto (enlaces públicos, privados «…-xxxpw» o «?p=xxx»), sin repetir."""
        out: List[str] = []
        for m in cls._ID_REPLAY.finditer(texto or ""):
            rid = m.group(1).lower() + ((m.group(2) or "").lower() or (f"-{m.group(3).lower()}pw" if m.group(3) else ""))
            if rid not in out:
                out.append(rid)
        return out

    def _privadas(self) -> List[Dict[str, Any]]:
        try:
            todas = json.loads((self.logs / "partidas_privadas.json").read_text(encoding="utf-8"))
        except Exception:
            return []
        return [p for p in todas if p.get("id", "").split("-")[0] in REG.formatos]

    def _guardar_privada(self, p: Dict[str, Any]) -> None:
        with self.lock:
            try:
                todas = json.loads((self.logs / "partidas_privadas.json").read_text(encoding="utf-8"))
            except Exception:
                todas = []
            todas = [x for x in todas if x.get("id") != p["id"]] + [p]
            (self.logs / "partidas_privadas.json").write_text(json.dumps(todas, ensure_ascii=False), encoding="utf-8")

    @staticmethod
    def _datos_log(log: str, users: List[str]) -> Dict[str, Any]:
        """Quién es quién y cuándo, sacado del propio log de la partida."""
        jug = {m.group(1): m.group(2) for m in re.finditer(r"^\|player\|(p[12])\|([^|\n]+)", log, re.M)}
        mios = {toid(u) for u in users}
        lado = "p1" if toid(jug.get("p1", "")) in mios else "p2" if toid(jug.get("p2", "")) in mios else None
        t = re.search(r"^\|t:\|(\d+)", log, re.M)
        t = int(t.group(1)) if t else int(time.time())
        otro = jug.get("p2" if lado == "p1" else "p1", "") if lado else ""
        return {"lado": lado, "yo": jug.get(lado, "") if lado else "", "rival": otro, "t": t,
                "fecha": time.strftime("%Y-%m-%d %H:%M", time.localtime(t))}

    def analizar_enlaces(self, my_team: str, texto: str) -> Dict[str, Any]:
        """Analiza seguidas las repeticiones cuyos enlaces vengan en el texto (las de la regulación activa y aún sin analizar)."""
        for pid, e in self.positions.items():
            if e.get("kind") == "lote" and not e["event"].is_set():
                return {"id": pid, "total": e["total"], "ya": 0, "otras": 0}
        ids = self.ids_de_texto(texto)
        if not ids:
            raise ValueError("No veo enlaces de repeticiones de Showdown en lo que has pegado")
        vistas = set(self._analizadas())
        mias = [i for i in ids if i.split("-")[0] in REG.formatos]
        pendientes = [{"id": i, "lado": None, "rival": "", "fecha": "", "t": 0, "bo3": "bo3" in i.split("-")[0], "privada": True}
                      for i in mias if i not in vistas][:20]
        entry = {"kind": "lote", "total": len(pendientes), "done": 0, "actual": None, "hechas": [], "error": None,
                 "event": threading.Event(), "t0": time.time()}
        pid = self._register(entry)
        threading.Thread(target=self._lote, args=(entry, list(reversed(pendientes)), my_team), daemon=True).start()
        return {"id": pid, "total": entry["total"], "ya": sum(1 for i in mias if i in vistas), "otras": len(ids) - len(mias)}

    def analizar_mis_partidas(self, my_team: str, ids: Optional[List[str]] = None, informe: bool = False) -> Dict[str, Any]:
        """Analiza en segundo plano tus partidas nuevas, una tras otra; sus errores pasan a «Repasar errores».
        informe=True (v55): vuelve a analizar las ya analizadas que se pidan, sólo para sacar su informe (sin volver
        a guardar sus errores ni contarlas otra vez)."""
        for pid, e in self.positions.items():
            if e.get("kind") == "lote" and not e["event"].is_set():
                return {"id": pid, "total": e["total"]}
        info = self.mis_partidas()
        if informe and ids:
            pendientes = [{**p, "reanalizar": p["analizada"]} for p in info["partidas"] if p["id"] in ids][:6]
        else:
            pendientes = [p for p in info["partidas"] if not p["analizada"] and (not ids or p["id"] in ids)][:25]
        entry = {"kind": "lote", "total": len(pendientes), "done": 0, "actual": None, "hechas": [], "error": None,
                 "event": threading.Event(), "t0": time.time()}
        pid = self._register(entry)
        threading.Thread(target=self._lote, args=(entry, pendientes, my_team), daemon=True).start()
        return {"id": pid, "total": entry["total"]}

    def _lote(self, entry, pendientes, my_team: str) -> None:
        try:
            ours = self._read_team(my_team) if my_team else []
            for p in reversed(pendientes):                 # de la más antigua a la más reciente
                entry["actual"] = p
                try:
                    log = self._replay_text("https://replay.pokemonshowdown.com/" + p["id"])
                    if not p.get("lado"):                  # pegada a mano: quién eres y contra quién, del log
                        p.update(self._datos_log(log, self.ajustes()["showdown"]))
                        entry["actual"] = p
                        if not p["lado"]:
                            raise ValueError("No juegas en esta partida con tu usuario de Showdown (míralo en Ajustes)")
                        self._guardar_privada({k: p[k] for k in ("id", "fecha", "t", "yo", "rival", "lado", "bo3")})
                    try:
                        self._guardar_info(p["id"], self._info_de_log(log, p["lado"], p.get("yo") or ""))
                    except Exception:
                        pass
                    with self.lock:
                        parsed = self.pool.main.call("replay_parse", log=log, ourTeam=ours, side=p["lado"])
                    sub = {"kind": "replay", "parsed": parsed, "turns": [None] * len(parsed["decisions"]), "done": 0,
                           "total": len(parsed["decisions"]), "cancel": False, "error": None, "my_team": my_team,
                           "event": threading.Event(), "t0": time.time()}
                    for i, d in enumerate(parsed["decisions"]):
                        self._ceder()
                        entry["paso"] = {"i": i + 1, "n": len(parsed["decisions"])}
                        try:
                            sub["turns"][i] = self._analyze_turn(parsed, d)
                        except Exception as ex:
                            sub["turns"][i] = {"turn": d["turn"], "skipped": True, "reason": str(ex)[:200]}
                        sub["done"] += 1
                    resumen = self._replay_summary(sub, save=not p.get("reanalizar"))
                    won = parsed.get("winner")
                    resumen["resultado"] = "" if not won else ("victoria" if won == parsed["ourName"] else "derrota")
                    self._marcar_analizada(p["id"], resumen)
                    for x in (getattr(self, "_mp_cache", None) or (0, 0, {"partidas": []}))[2]["partidas"]:
                        if x["id"] == p["id"]:
                            x["resumen"] = resumen
                    entry["hechas"].append({**p, "resumen": resumen})
                except Exception as ex:
                    entry["hechas"].append({**p, "error": str(ex).splitlines()[0][:200]})
                entry["done"] += 1
        except Exception as ex:
            entry["error"] = str(ex).splitlines()[0][:300]
        finally:
            entry["actual"] = None
            entry["event"].set()

    def lote_progress(self, pid: str) -> Dict[str, Any]:
        e = self.positions.get(pid)
        if not e or e.get("kind") != "lote":
            return {"error": "Análisis caducado"}
        return {"done": e["done"], "total": e["total"], "ready": e["event"].is_set(), "error": e["error"],
                "actual": e["actual"], "hechas": e["hechas"], "paso": e.get("paso")}

    def replay_progress(self, rid: str) -> Dict[str, Any]:
        e = self.positions.get(rid)
        if not e or e.get("kind") != "replay":
            return {"done": 0, "total": 0}
        brief = [None if t is None else {k: t[k] for k in ("turn", "skipped", "reason", "tone", "points", "loss", "mine", "best", "partial") if k in t}
                 for t in e["turns"]]
        return {"done": e["done"], "total": e["total"], "ready": e["event"].is_set(), "turns": brief,
                "summary": self._replay_summary(e), "error": e["error"]}

    def replay_turn(self, rid: str, idx: int) -> Dict[str, Any]:
        e = self.positions.get(rid)
        if not e or e.get("kind") != "replay":
            raise ValueError("Análisis caducado; vuelve a cargar la partida")
        t = e["turns"][idx]
        if not t or t.get("skipped"):
            raise ValueError("Ese turno no se ha podido analizar")
        parsed = e["parsed"]
        view = self._view(t["world"])
        return {**{k: v for k, v in t.items() if k != "world"}, "view": view, "kind": "lead" if t["turn"] == 1 else "medio",
                "rival": f"{parsed['oppName']}", "preview": parsed["preview"], "hiddenBench": True,
                "theirsSheet": e["sheet_cards"]["theirs"], "sheets": e["sheet_cards"]}

    def replay_practice(self, rid: str, idx: int) -> Dict[str, Any]:
        e = self.positions.get(rid)
        if not e or e.get("kind") != "replay":
            raise ValueError("Análisis caducado; vuelve a cargar la partida")
        parsed = e["parsed"]
        d = parsed["decisions"][idx]
        pos = {"state": d["state"], "kind": "lead" if d["turn"] == 1 else "medio", "turn": d["turn"], "preview": parsed["preview"]}
        return self._present(pos, parsed["sheets"]["ours"], parsed["sheets"]["theirs"], e["my_team"],
                             f"{parsed['oppName']}", True)

    # ------------------------------------------------------------------ revisar a la app (tú juzgas sus desacuerdos)
    REV_FIELDS = ["fecha", "replay", "lado", "turno", "rating", "jugador", "app", "perdida", "categorias", "veredicto", "nota"]

    # ------------------------------------------------------------------ experiencia (engine/experiencia.json)
    _POLICY = {"mtime": None, "cfg": {}}

    def _policy_cfg(self) -> Dict[str, Any]:
        f = ROOT / "engine" / "experiencia.json"
        try:
            mt = f.stat().st_mtime
        except OSError:
            self._POLICY.update(mtime=None, cfg={})
            return {}
        if self._POLICY["mtime"] != mt:
            try:
                cfg = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                cfg = {}
            if self._POLICY["mtime"] is not None:          # cambió: los motores la vuelven a leer
                for e in self.pool.engines:
                    try:
                        e.call("policy_reload")
                    except Exception:
                        pass
            self._POLICY.update(mtime=mt, cfg=cfg)
        return self._POLICY["cfg"]

    def _policy_lp(self, state, ours) -> Optional[List[float]]:
        if not self._policy_cfg():
            return None
        try:
            with self.lock:
                r = self.pool.main.call("policy_logp", state=state, choices=[o["choice"] for o in ours])
            return r.get("lp")
        except Exception:
            return None

    @staticmethod
    def _exp_summary(lp, valid, ours) -> List[Dict[str, Any]]:
        import math
        mx = max(lp[i] for i in valid)
        w = {i: math.exp(lp[i] - mx) for i in valid}
        z = sum(w.values()) or 1.0
        top = sorted(valid, key=lambda i: -w[i])[:3]
        return [{"label": ours[i]["label"], "p": round(100 * w[i] / z)} for i in top]

    def _latest_detail(self, banco: str = "hoja"):
        """El detalle de la última calibración con ese banco. Para el banco con hojas abiertas, si no hay ninguna
        vale la última de otro tipo (ladder o recientes), pero nunca la del banco limpio, que va aparte."""
        d = self.logs / "calibracion"
        otras = []
        for f in reversed(sorted(d.glob("calibracion_*_detalle.json"))):
            try:
                summ = json.loads(f.with_name(f.name.replace("_detalle", "")).read_text(encoding="utf-8"))
            except Exception:
                otras.append(f)
                continue
            if summ.get("banco") == banco:
                return f, summ
            if summ.get("banco") != "limpio":
                otras.append(f)
        return (otras[0], None) if banco == "hoja" and otras else (None, None)

    def _revision_pendientes(self):
        """Los desacuerdos que te quedan por juzgar: primero los del banco limpio (en orden al azar fijo) y, si no
        hay o se han acabado, los del banco con hojas (por gravedad). Devuelve (casos, resumen, banco); banco es
        None si aún no hay ninguna calibración."""
        done = {f"{r['replay']}|{r['lado']}|{r['turno']}" for r in self._revision_rows()}
        ultimo = ([], None, None)
        for banco in ("limpio", "hoja"):
            f, summ = self._latest_detail(banco)
            if not f:
                continue
            dec = json.loads(f.read_text(encoding="utf-8"))
            pend = revisar.pendientes(dec, done, LOSS_ERROR, azar=(banco == "limpio"))
            if pend:
                return pend, summ, banco
            ultimo = ([], summ, banco)
        return ultimo

    def _calibracion_limpio(self) -> Optional[Dict[str, Any]]:
        """La última medida con el banco limpio (para «Mi progreso»), o None si aún no se ha hecho."""
        try:
            c = json.loads(REG.archivo(self.logs / "calibracion" / "ultima_limpio.json").read_text(encoding="utf-8"))
            return {k: c.get(k) for k in ("fecha", "replays", "decisiones", "acuerdo", "aceptables", "juez")}
        except Exception:
            return None

    def _revision_rows(self) -> List[Dict[str, str]]:
        f = self.logs / "revision.csv"
        if not f.exists():
            return []
        with open(f, newline="", encoding="utf-8") as fh:
            return list(csv.DictReader(fh))

    def revision_next(self) -> Dict[str, Any]:
        pend, summ, banco = self._revision_pendientes()
        if banco is None:
            raise ValueError("Primero mide la app (mantenimiento.bat, opción 9): aquí salen las jugadas en las que no está de acuerdo con jugadores fuertes")
        if not pend:
            if revisar.load_limpio()["ids"]:
                raise ValueError("Ya has revisado todos los desacuerdos. Saldrán más cuando cambie el juez y vuelvas a medir (mantenimiento.bat, opción 9).")
            raise ValueError("Ya has revisado todos los desacuerdos. Para tener más: mantenimiento.bat, opción 9 (banco limpio).")
        from .calibrar import fetch_log
        last_err = None
        for x in pend[:6]:          # si una no se puede reconstruir (o ya no es desacuerdo), la siguiente
            try:
                log = fetch_log(x["replay"])
                with self.lock:
                    parsed = self.pool.main.call("replay_parse", log=log, ourTeam=[], side=x["side"])
                d = next(dd for dd in parsed["decisions"] if dd["turn"] == x["turn"])
                t = self._analyze_turn(parsed, d, fija=True)      # los mismos mundos posibles que al medir
                if t.get("skipped"):
                    raise ValueError(t.get("reason") or "turno no reproducible")
                if t["tone"] != "bad":
                    raise ValueError("al volver a analizarla, la app ya no la marca como error")
                with self.lock:
                    sheet_ours = self.pool.main.call("sheet", team=parsed["sheets"]["ours"], mine=True)
                    sheet_theirs = self.pool.main.call("sheet", team=parsed["sheets"]["theirs"])
                # lo que se guarda es el análisis que ves ahora (puede variar algo respecto a la calibración)
                x = dict(x, best=t["best"], loss=t["loss"], cats=t.get("cats") or x.get("cats") or [])
                rid = self._register({"kind": "revision", "x": x})
                view = self._view(t["world"])
                return {**{k: v for k, v in t.items() if k not in ("world", "_raw")}, "view": view,
                        "kind": "lead" if t["turn"] == 1 else "medio", "rival": f"{parsed['oppName']}",
                        "preview": parsed["preview"], "hiddenBench": True, "theirsSheet": sheet_theirs,
                        "sheets": {"ours": sheet_ours, "theirs": sheet_theirs},
                        "rev": {"id": rid, "replay": x["replay"], "player": x.get("player"), "rating": x.get("rating"),
                                "turn": x["turn"], "jugador": x["mine"], "app": x["best"], "loss": x["loss"],
                                "cats": x.get("cats") or [], "pending": len(pend), "banco": banco,
                                "url": f"https://replay.pokemonshowdown.com/{x['replay']}",
                                "fecha_cal": (summ or {}).get("fecha")}}
            except Exception as e:
                last_err = e
                with open(self.logs / "revision.csv", "a", newline="", encoding="utf-8") as fh:
                    w = csv.DictWriter(fh, fieldnames=self.REV_FIELDS)
                    if fh.tell() == 0:
                        w.writeheader()
                    w.writerow({"fecha": time.strftime("%Y-%m-%d %H:%M"), "replay": x["replay"], "lado": x["side"],
                                "turno": x["turn"], "veredicto": "omitida", "nota": str(e)[:120]})
        raise ValueError(f"No pude reconstruir esas posiciones ({last_err}). Prueba otra vez.")

    def revision_answer(self, rid: str, veredicto: str, nota: str = "") -> Dict[str, Any]:
        e = self.positions.get(rid)
        if not e or e.get("kind") != "revision":
            raise ValueError("Revisión caducada; pide la siguiente")
        if veredicto not in ("jugador", "app", "ambas", "nose"):
            raise ValueError("Veredicto no válido")
        x = e["x"]
        with open(self.logs / "revision.csv", "a", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=self.REV_FIELDS)
            if fh.tell() == 0:
                w.writeheader()
            w.writerow({"fecha": time.strftime("%Y-%m-%d %H:%M"), "replay": x["replay"], "lado": x["side"], "turno": x["turn"],
                        "rating": x.get("rating") or "", "jugador": x["mine"], "app": x["best"], "perdida": x["loss"],
                        "categorias": ";".join(c["cat"] for c in (x.get("cats") or [])), "veredicto": veredicto,
                        "nota": (nota or "")[:500]})
        return {"ok": True, "stats": self.revision_stats()}

    # ------------------------------------------------------------------ «No me convence» y «Mis dudas» (v64)
    def duda_guardar(self, pid: str, nota: str = "") -> Dict[str, Any]:
        e = self.positions.get(pid)
        if not e or "pos" not in e:
            raise ValueError("Ejercicio caducado")
        u = e.get("ultima")
        if not u:
            raise ValueError("Primero confirma tu jugada")
        if e.get("duda_id"):
            return {"ok": True, "id": e["duda_id"], "ya": True, "stats": self.dudas.stats()}
        it = self.dudas.add({"tipo": e["pos"].get("kind"), "my_team": e.get("my_team"), "rival_file": e.get("rival_file"),
                             "rival": e.get("rival"), "realistic": bool(e.get("realistic")), "ours": e.get("ours"),
                             "theirs": e.get("theirs"), "pos": e["pos"], "eleccion": u["label"], "choice": u["choice"],
                             "mejor": u["best"], "mejor_choice": u["best_choice"], "veredicto": u["verdict"], "tone": u["tone"],
                             "perdida": u["loss"], "cats": u.get("cats") or [], "nota": (nota or "")[:500],
                             "repaso_id": e.get("repaso_id") or e.get("review_id")})
        e["duda_id"] = it["id"]
        return {"ok": True, "id": it["id"], "stats": self.dudas.stats()}

    def dudas_estado(self) -> Dict[str, Any]:
        return self.dudas.stats()

    def duda_siguiente(self, did: str = "") -> Dict[str, Any]:
        """La duda más antigua sin juzgar, analizada más a fondo: el doble de mundos y de tiradas, y dos turnos."""
        pend = self.dudas.pendientes()
        if not pend:
            raise ValueError("No tienes dudas pendientes. Pulsa «No me convence» en un ejercicio cuyo veredicto no te cuadre.")
        d = next((x for x in pend if x["id"] == did), None) or pend[0]
        view, sheet, my_sheet, hidden = self._vista(d["pos"], d["ours"], d["theirs"], d.get("realistic"))
        pid = self._register({"pos": d["pos"], "rival": d.get("rival"), "t0": time.time(), "ours": d["ours"],
                              "theirs": d["theirs"], "my_team": d.get("my_team"), "rival_file": d.get("rival_file"),
                              "realistic": d.get("realistic"), "kind": "duda", "duda": d["id"]})
        with self._primer_plano():
            r = self._evaluate(pid, d["choice"], d["eleccion"], otra_vez=True, fondo=True)
        fondo = {"un_turno": r.get("un_turno"), "dos_turnos": r.get("dos_turnos"), "verdict": r["verdict"], "tone": r["tone"],
                 "fecha": time.strftime("%Y-%m-%d %H:%M")}
        self.positions[pid]["fondo"] = fondo
        return {**r, "id": pid, "view": view, "kind": d["pos"].get("kind"), "turn": d["pos"].get("turn"),
                "rival": self.nombre_equipo(d["rival_file"]) if d.get("rival_file") else d.get("rival"),
                "preview": d["pos"].get("preview"), "hiddenBench": hidden, "theirsSheet": sheet,
                "sheets": {"ours": my_sheet, "theirs": sheet}, "realistic": d.get("realistic"),
                "duda": {"id": d["id"], "pid": pid, "fecha": d["creado"], "eleccion": d["eleccion"], "mejor": d["mejor"],
                         "veredicto": d["veredicto"], "tone": d["tone"], "perdida": d["perdida"], "nota": d.get("nota") or "",
                         "pendientes": len(pend), "fondo": fondo}}

    def duda_juzgar(self, did: str, juicio: str, nota: str = "", pid: str = "") -> Dict[str, Any]:
        if juicio not in ("yo", "app", "ambas", "nose"):
            raise ValueError("Veredicto no válido")
        e = self.positions.get(pid) or {}
        it = self.dudas.juzgar(did, juicio, nota, e.get("fondo"))
        quitado = False
        if juicio in ("yo", "ambas") and it.get("repaso_id"):
            quitado = self.repaso.quitar(it["repaso_id"])         # no era un error: fuera de «Repasar errores»
        return {"ok": True, "quitado_de_repaso": quitado, "stats": self.dudas.stats()}

    def _last_experience(self) -> Optional[Dict[str, Any]]:
        f = self.logs / "calibracion" / "experiencia" / "ultimo.json"
        try:
            j = json.loads(f.read_text(encoding="utf-8"))
            ev = j.get("evaluacion") or {}
            return {"fecha": j.get("fecha"), "activo": j.get("activo"), "beta": j.get("beta"), "rescate": j.get("rescate"),
                    "metricas": j.get("metricas"), "base": (ev.get("tabla") or [None])[0], "elegido": ev.get("elegido")}
        except Exception:
            return None

    def _last_experiment(self) -> Optional[Dict[str, Any]]:
        f = self.logs / "calibracion" / "experimentos" / "ultimo.json"
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            return None

    def revision_stats(self) -> Dict[str, Any]:
        rows = [r for r in self._revision_rows() if r.get("veredicto") in ("jugador", "app", "ambas", "nose")]
        judged = [r for r in rows if r["veredicto"] != "nose"]
        cnt = {k: sum(r["veredicto"] == k for r in rows) for k in ("jugador", "app", "ambas", "nose")}
        app_ok = cnt["app"] / len(judged) if judged else None
        by = defaultdict(lambda: [0, 0])
        for r in judged:
            for c in (r.get("categorias") or "").split(";"):
                if c:
                    by[c][0] += 1
                    by[c][1] += r["veredicto"] == "app"
        cats = sorted(({"cat": c, "label": CATEGORIAS.get(c, c), "n": v[0], "app": round(100 * v[1] / v[0])}
                       for c, v in by.items()), key=lambda x: x["app"])
        est = None
        try:
            _, summ = self._latest_detail()
            if summ and app_ok is not None:
                bad = 100 - summ["acuerdo"] - summ["aceptables"]
                # de las que marca como error, sólo acierta en la parte que tú le das la razón
                est = round(summ["acuerdo"] + summ["aceptables"] * 0.5 + bad * app_ok, 1)
        except Exception:
            est = None
        prueba = None
        try:
            pf = self.logs / "calibracion" / "prueba_revision.json"
            pj = json.loads(pf.read_text(encoding="utf-8")) if pf.exists() else {"casos": []}
            prueba = {k: pj.get(k) for k in ("fecha", "n", "falsos", "n_jugador", "aciertos", "n_app", "grupos")}
            prueba["historial"] = (pj.get("historial") or [])[-6:]
            if pj.get("casos") is not None:        # al día: con lo que has juzgado desde la última prueba
                prueba["grupos"] = revisar.resumen_prueba(revisar.casos_al_dia(pj["casos"], self._revision_rows()),
                                                          revisar.load_limpio())["grupos"]
        except Exception:
            pass
        banco = revisar.load_limpio()
        revisadas = {g: sum(revisar.grupo(r["replay"], banco) == g for r in rows) for g in ("examen", "ajuste")}
        pendientes = None
        try:
            f, _ = self._latest_detail("limpio")
            if f:
                done = {f"{r['replay']}|{r['lado']}|{r['turno']}" for r in self._revision_rows()}
                pendientes = len(revisar.pendientes(json.loads(f.read_text(encoding="utf-8")), done, LOSS_ERROR, azar=True))
        except Exception:
            pendientes = None
        return {"total": len(rows), "counts": cnt, "app_ok": None if app_ok is None else round(100 * app_ok, 1),
                "cats": cats, "estimate": est, "prueba": prueba,
                "limpio": {"revisadas": revisadas, "pendientes": pendientes}}

    # ------------------------------------------------------------------ velocidades y daños
    def _recent_rival(self, my_team: str) -> str:
        """Rival del metajuego, con preferencia por los equipos más recientes (número de MC más alto)."""
        def num(t):
            m = re.match(r"[A-Za-z]+(\d+)_", Path(t["path"]).name)
            return int(m.group(1)) if m else 0
        pool = [t for t in self.team_files() if t["path"] != my_team and "/" in t["path"].replace("teams/", "", 1)] or \
               [t for t in self.team_files() if t["path"] != my_team]
        pool.sort(key=num, reverse=True)
        if random.random() < 0.65:
            pool = pool[:120]
        return random.choice(pool)["path"]

    def _rival_meta(self, my_team: str) -> str:
        """Rival con los Pokémon que más vas a ver: cuanto más usados sus Pokémon en la regulación, más sale."""
        freq = self._frecuencias_meta()
        pool, pesos = [], []
        for t in self.team_files():
            if t["path"] == my_team or t["grupo"] == "mios":
                continue
            f = ROOT / t["path"]
            m = re.match(r"^([A-Z]{1,3}\d{1,5})_", f.name)
            meta = self.nombres.meta_de(f.parent).get(m.group(1)) if m else None
            pk = {re.sub(r"-Mega(-[XYZ])?$", "", x) for x in (meta or {}).get("pokemon") or []}
            pool.append(t["path"])
            pesos.append(sum(freq.get(x, 0) for x in pk) ** 2 + 0.01)
        return random.choices(pool, weights=pesos)[0] if pool else self._recent_rival(my_team)

    def _quiz_generar(self, my_team: str, rival: str, kind: str):
        ours = self._read_team(my_team)
        rival_file = rival or self._rival_meta(my_team)
        theirs = self._read_team(rival_file)
        q = None
        for _ in range(4):
            with self.lock:
                q = self.pool.main.call("quiz_question", ours=ours, theirs=theirs, kind=kind)
            if q:
                break
            if not rival:
                rival_file = self._rival_meta(my_team)
                theirs = self._read_team(rival_file)
        if not q:
            raise ValueError("No he encontrado una pregunta interesante con estos equipos; prueba otra vez")
        rival_name = self.nombre_equipo(rival_file)
        q["rival"] = rival_name
        return q, rival_name

    def _quiz_preparar(self, clave) -> None:
        threading.Thread(target=self._quiz_preparar_ya, args=(clave,), daemon=True).start()

    def _quiz_preparar_ya(self, clave) -> None:
        if clave in self._quiz_listas:
            return
        lista = {"event": threading.Event()}
        self._quiz_listas = {clave: lista}         # sólo la de los ajustes actuales
        try:
            lista["hecha"] = self._quiz_generar(*clave)
        except Exception as e:
            lista["error"] = str(e)
        finally:
            lista["event"].set()

    def quiz_next(self, my_team: str, rival: str, kind: str) -> Dict[str, Any]:
        item = self.quiz.due() if random.random() < 0.4 else None
        if item and (kind in ("", "mix") or item["q"]["type"] == kind):
            q, rv, rival_name = item["q"], True, item["q"].get("rival", "")
        else:
            clave = (my_team, rival, kind)
            lista = self._quiz_listas.pop(clave, None)
            hecha = None
            if lista:
                lista["event"].wait(timeout=30)
                hecha = lista.get("hecha")
            q, rival_name = hecha or self._quiz_generar(my_team, rival, kind)
            rv = False
            self._quiz_preparar(clave)            # la siguiente, mientras contestas ésta
        qid = uuid.uuid4().hex[:10]
        self.quiz_pending[qid] = {"q": q, "review": rv}
        if len(self.quiz_pending) > 300:
            for k in list(self.quiz_pending)[:150]:
                self.quiz_pending.pop(k, None)
        public = {k: v for k, v in q.items() if k not in ("answer", "explanation", "key")}
        return {"id": qid, "review": rv, **public, "stats": self.quiz.stats()}

    def quiz_answer(self, qid: str, choice: str, ms: int, timeout: bool) -> Dict[str, Any]:
        e = self.quiz_pending.pop(qid, None)
        if not e:
            raise ValueError("Pregunta caducada")
        q = e["q"]
        ok = (choice == q["answer"]) and not timeout
        info = self.quiz.record(q, ok, int(ms or 0), timeout, e["review"])
        return {"correct": ok, "answer": q["answer"], "explanation": q["explanation"], "review": info,
                "timeout": timeout, "stats": self.quiz.stats()}

    # ------------------------------------------------------------------ team preview
    def _pick_rival(self, my_team: str, rival: str) -> str:
        top = {str(p.relative_to(ROOT)).replace("\\", "/") for p in (ROOT / "teams").glob("*.txt")}
        candidates = [t for t in self.team_files() if t["path"] != my_team and t["path"] not in top] or \
                     [t for t in self.team_files() if t["path"] != my_team]
        return rival if rival else random.choice(candidates)["path"]

    def preview_new(self, my_team: str, rival: str, realistic: bool = False) -> Dict[str, Any]:
        e = self._tomar_preview((my_team, rival, bool(realistic)))
        if e is not None:                          # ya estaba preparado (o a medias): sale al momento
            self._cancelar_previews(e)
            e["t0"] = time.time()
            if e["ref_event"].is_set():            # y ya se puede ir preparando el siguiente
                threading.Thread(target=self._preparar_preview, args=(my_team, rival, bool(realistic)), daemon=True).start()
            return self._preview_out(self._register(e), e, None)
        ours = self._read_team(my_team)
        rival_file = self._pick_rival(my_team, rival)
        theirs = self._read_team(rival_file)
        if len(ours) < 4 or len(theirs) < 4:
            raise ValueError("Hacen falta equipos de al menos 4 Pokémon")
        return self._start_preview(ours, theirs, my_team, rival_file, realistic, pedido=rival)

    # ------------------------------------------------------------------ el siguiente team preview, preparado
    def _tomar_preview(self, clave) -> Optional[Dict[str, Any]]:
        """El team preview preparado en segundo plano con esos ajustes (equipo, rival pedido, realista), si lo hay.
        Si aún se está calculando, deja de apartarse: desde ahora es lo que esperas."""
        e = self._pv_sig.pop(clave, None)
        if e is None or e["cancel"] or e["error"]:
            return None
        with self._fg_cv:
            e["fondo"] = False
            self._fg_cv.notify_all()
        return e

    def _preparar_preview(self, my_team: str, rival: str, realistic: bool = True) -> None:
        """Calcula un team preview entero en segundo plano (mientras haces otra cosa), apartándose en cuanto esperas
        algo. Sólo se guarda uno: el de los últimos ajustes."""
        clave = (my_team, rival, bool(realistic))
        if clave in self._pv_sig:
            return
        try:
            ours = self._read_team(my_team)
            rival_file = self._pick_rival(my_team, rival)
            theirs = self._read_team(rival_file)
            if len(ours) < 4 or len(theirs) < 4:
                return
            e, tasks = self._preview_entry(ours, theirs, my_team, rival_file, realistic)
        except Exception:
            return
        e["fondo"], e["pedido"] = True, rival
        for viejo in self._pv_sig.values():
            viejo["cancel"] = True
        self._pv_sig = {clave: e}
        self._compute_preview(e, tasks)

    def _cancelar_previews(self, salvo=None) -> None:
        for e in self.positions.values():          # cancelar cálculos de ejercicios anteriores
            if e.get("kind") == "preview" and e is not salvo:
                e["cancel"] = True

    def preview_bo3(self, pid: str) -> Dict[str, Any]:
        """Partida 2 (o 3) del Bo3 contra el mismo rival: te dice qué trajo y con qué lead abrió en la anterior.
        Lo que trajo sale de su modelo (lo más probable, con algo de azar). En la siguiente lo más probable es que
        repita: su lead anterior pesa el doble y los mismos 4, la mitad más. Es una estimación, no lo que haría
        un rival concreto."""
        e = self.positions.get(pid)
        if not e or e.get("kind") != "preview":
            raise ValueError("Ejercicio caducado; pide un team preview nuevo")
        juego = e.get("bo3_game", 1) + 1
        if juego > 3:
            raise ValueError("El Bo3 ya ha terminado: pide un team preview nuevo")
        e["event"].wait(900)
        if e["error"]:
            raise ValueError(e["error"])
        R = e["setup"]["rivalLeads"]
        rev = random.choices(R, weights=[r["p"] for r in R])[0]
        Th = e["setup"]["theirs"]
        nuevo = [dict(r, p=r["p"] * (2.0 if r["pair"] == rev["pair"] else 1.0) * (1.5 if sorted(r["order"]) == sorted(rev["order"]) else 1.0))
                 for r in R]
        tot = sum(r["p"] for r in nuevo) or 1.0
        for r in nuevo:
            r["p"] = r["p"] / tot
        nuevo.sort(key=lambda r: -r["p"])
        setup = dict(e["setup"], rivalLeads=nuevo)
        out = self._start_preview(e["orig_ours"], e["orig_theirs"], e["my_team"], e["rival_file"], e.get("realistic", False),
                                  setup=setup, vals=e["vals"], rolls=e["rolls"], ref=e.get("ref"))
        visto = {"juego": juego - 1, "lead": [Th[i]["name"] for i in rev["order"][:2]], "atras": [Th[i]["name"] for i in rev["order"][2:4]]}
        historial = e.get("bo3_hist", []) + [visto]
        nuevo_e = self.positions[out["id"]]
        nuevo_e["bo3_game"], nuevo_e["bo3_hist"] = juego, historial
        out["bo3"] = {"juego": juego, "historial": historial}
        return out

    ROLL_WEIGHT = 4      # una tarea de partidas enteras pesa como 4 de turno 1 en la barra de progreso

    REF_SEMILLAS = (17, 1017, 2017, 3017)   # la nota: tu selección y las mejores, con 4 tandas de partidas y su lead
    REF_TOP = 3                             # cuántas de las mejores se afinan mientras piensas
    PV_PARTIDAS = 32                        # partidas simuladas por tanda (repartidas entre los leads del rival)

    def _start_preview(self, ours, theirs, my_team, rival_file, realistic, setup=None, vals=None, review=None,
                       rolls=None, ref=None, pedido=None):
        e, tasks = self._preview_entry(ours, theirs, my_team, rival_file, realistic, setup=setup, vals=vals,
                                       review=review, rolls=rolls, ref=ref)
        e["pedido"] = pedido
        self._cancelar_previews()
        pid = self._register(e)
        self._lanzar_preview(e, tasks)
        return self._preview_out(pid, e, review)

    def _preview_entry(self, ours, theirs, my_team, rival_file, realistic, setup=None, vals=None, review=None,
                       rolls=None, ref=None):
        if setup is None or "bring" not in setup:
            work_theirs = setup["sets"]["theirs"] if setup else theirs
            if realistic and setup is None:   # sólo su hoja: SP y naturalezas estimados
                with self.lock:
                    work_theirs = self.pool.main.call("guess_team", team=theirs)
            with self.lock:
                fresh = self.pool.main.call("preview_setup", ours=setup["sets"]["ours"] if setup else ours, theirs=work_theirs)
            if setup is None:
                setup = fresh
            else:   # repaso guardado antes de existir la selección de 4
                setup = dict(setup, bring=fresh["bring"])
        tasks = [] if vals else [("lead", _k(p["pair"]), _k(r["pair"]), p["order"], r["order"])
                                 for r in setup["rivalLeads"] for p in setup["myPairs"]]
        if not rolls:
            tasks += [("roll", _k(b["set"]), b["order"]) for b in setup["bring"]]
        tasks.sort(key=lambda t: t[0] != "roll")   # primero las partidas enteras (más largas)
        weight = sum(self.ROLL_WEIGHT if t[0] == "roll" else 1 for t in tasks)
        w_ref = self.REF_TOP * len(self.REF_SEMILLAS) * self.ROLL_WEIGHT   # lo que se afina después (como mucho)
        entry = {"kind": "preview", "setup": setup, "vals": dict(vals or {}), "rolls": dict(rolls or {}), "done": 0,
                 "total": weight + w_ref, "t0": time.time(), "rival": Path(rival_file).stem,
                 "ours": setup["sets"]["ours"], "theirs": setup["sets"]["theirs"], "event": threading.Event(),
                 "ref_event": threading.Event(), "ref": {k: dict(v) for k, v in (ref or {}).items()}, "ref_lock": threading.Lock(),
                 "cancel": False, "error": None, "realistic": realistic, "my_team": my_team, "fondo": False,
                 "rival_file": rival_file, "orig_ours": ours, "orig_theirs": theirs,
                 "review_id": review["id"] if review else None}
        return entry, tasks

    def _lanzar_preview(self, entry, tasks) -> None:
        threading.Thread(target=self._compute_preview, args=(entry, tasks), daemon=True).start()

    def _preview_out(self, pid, entry, review) -> Dict[str, Any]:
        setup = entry["setup"]
        ultima = None
        if not review:
            try:
                ultima = self.tp_ultima(entry["my_team"], entry["rival_file"], setup["ours"], setup["theirs"])
            except Exception:
                ultima = None
        return {"id": pid, "kind": "preview", "rival": self.nombre_equipo(entry["rival_file"]), "ours": setup["ours"],
                "theirs": setup["theirs"], "total": entry["total"], "realistic": entry["realistic"],
                "review": self._review_info(review), "ultima": ultima}

    # ------------------------------------------------------------------ v58: tu última vez en el team preview
    @staticmethod
    def _base(n: str) -> str:
        return re.sub(r"-Mega(-[XYZ])?$", "", n or "")

    def _tp_guardar(self, e, sel, best, win_mine, win_best, pts, tone, r_mine=None, r_best=None) -> None:
        f = self.logs / "tp_historial.json"
        with self._tp_lock:
            try:
                h = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                h = []
            h.append({"fecha": time.strftime("%Y-%m-%d %H:%M"), "team": e.get("my_team"), "rival": e["rival"],
                      "rivalNombre": self.nombre_equipo(e["rival_file"]),
                      "rival6": [self._base(x["name"]) for x in e["setup"]["theirs"]],
                      "sel": sel, "best": best, "winMine": round(win_mine, 3), "winBest": round(win_best, 3),
                      "pts": pts, "tone": tone,
                      **({"riesgoMine": round(r_mine, 2), "riesgoBest": round(r_best, 2)} if r_mine is not None else {})})
            tmp = f.with_suffix(".tmp")
            tmp.write_text(json.dumps(h[-400:], ensure_ascii=False), encoding="utf-8")
            tmp.replace(f)

    def tp_ultima(self, my_team: str, rival_file: str, ours, theirs) -> Optional[Dict[str, Any]]:
        """La última vez que elegiste contra este equipo o uno parecido (4 o más Pokémon iguales), con tu equipo de ahora."""
        mios = {x["name"] for x in ours}
        rival6 = {self._base(x["name"]) for x in theirs}
        stem = Path(rival_file).stem
        try:
            h = json.loads((self.logs / "tp_historial.json").read_text(encoding="utf-8"))
        except Exception:
            h = []
        mejor, clave = None, None
        for x in h:
            if not set(x.get("sel") or []) <= mios or len(x.get("sel") or []) != 4:
                continue
            igual = 6 if x.get("rival") == stem else len(rival6 & set(x.get("rival6") or []))
            if igual < 4:
                continue
            k = (igual, x.get("fecha") or "")
            if clave is None or k > clave:
                mejor, clave = x, k
        if mejor:
            return {"fecha": mejor["fecha"], "iguales": clave[0], "mismo": mejor.get("rival") == stem,
                    "rivalNombre": mejor.get("rivalNombre"), "sel": mejor["sel"], "best": mejor.get("best"),
                    "winMine": mejor.get("winMine"), "winBest": mejor.get("winBest"), "pts": mejor.get("pts"),
                    "riesgoMine": mejor.get("riesgoMine"), "riesgoBest": mejor.get("riesgoBest"),
                    "tone": mejor.get("tone")}
        # de antes de la v58: en ejercicios.csv sólo está el mismo equipo rival (y lo que elegiste, en texto)
        f = self.logs / "ejercicios.csv"
        if not f.exists():
            return None
        for r in reversed(list(csv.DictReader(open(f, encoding="utf-8")))):
            if r.get("tipo") != "preview" or r.get("rival") != stem:
                continue
            def nombres(t):
                m = re.match(r"^(.*?) · atrás (.*)$", t or "")
                if not m:
                    return None
                l = [x.strip() for x in m.group(1).split(" + ")] + [x.strip() for x in m.group(2).split(",")]
                return l if len(l) == 4 and set(l) <= mios else None
            sel = nombres(r.get("eleccion"))
            if not sel:
                continue
            pts = int(float(r.get("puntos") or 0))
            return {"fecha": r.get("fecha"), "iguales": 6, "mismo": True, "rivalNombre": self.nombre_equipo(rival_file),
                    "sel": sel, "best": nombres(r.get("mejor")), "winMine": None, "winBest": None, "pts": pts,
                    "tone": "good" if pts >= 90 else "ok" if pts >= 60 else "bad"}
        return None

    # ------------------------------------------------------------------ v58: consulta (velocidades del meta y daño)
    VAR_MIN = 0.25       # v75: variantes (objeto, habilidad, naturaleza) con al menos esta parte de su Pokémon
    VAR_MAX = 3

    def _meta_de_equipo(self, f: Path) -> Optional[Dict[str, Any]]:
        m = re.match(r"^([A-Z]{1,3}\d{1,5})_", f.name)
        return self.nombres.meta_de(f.parent).get(m.group(1)) if m else None

    def _pesos_meta(self) -> Dict[str, float]:
        """v75: peso de cada equipo descargado de la regulación (reciente y bien clasificado pesa más)."""
        files = [t for t in self.team_files() if t["grupo"] != "mios"]
        firma = (len(files), max(((ROOT / t["path"]).stat().st_mtime for t in files), default=0))
        cache = getattr(self, "_pesos_cache", None)
        if cache and cache[0] == firma:
            return cache[1]
        metas = {t["path"]: self._meta_de_equipo(ROOT / t["path"]) for t in files}
        nueva = fecha_mas_nueva(metas.values())
        out = {p: peso_equipo(m, nueva) for p, m in metas.items()}
        self._pesos_cache = (firma, out)
        return out

    def _sets_meta(self) -> Dict[str, Dict[str, Any]]:
        """Por especie (forma base): el set más usado en los equipos de la regulación, en qué % de equipos sale y (v75)
        sus variantes comunes. Cada equipo pesa según lo reciente que es y cómo quedó (pesos_meta)."""
        files = [t for t in self.team_files() if t["grupo"] != "mios"]
        firma = (len(files), max(((ROOT / t["path"]).stat().st_mtime for t in files), default=0))
        if self._meta_cache and self._meta_cache[0] == firma:
            return self._meta_cache[1]
        pesos = self._pesos_meta()
        por: Dict[str, Dict[str, Any]] = {}
        total = 0.0
        for t in files:
            try:
                txt = (ROOT / t["path"]).read_text(encoding="utf-8")
                with self.lock:
                    team = self.pool.main.call("import", text=txt)
            except Exception:
                continue
            w = pesos.get(t["path"], 1.0)
            total += w
            vistos = set()
            for st in team:
                base = self._base(st.get("species") or st.get("name") or "")
                if not base or base in vistos:
                    continue
                vistos.add(base)
                d = por.setdefault(base, {"n": 0, "w": 0.0, "var": {}})
                d["n"] += 1
                d["w"] += w
                v = d["var"].setdefault((st.get("item") or "", st.get("ability") or "", st.get("nature") or ""), {"w": 0.0, "sets": []})
                v["w"] += w
                v["sets"].append(st)
        out = {}
        for base, d in por.items():
            vs = sorted(d["var"].values(), key=lambda v: -v["w"])
            scarf = sum(v["w"] for kk, v in d["var"].items() if kk[0].lower() == "choice scarf")
            variantes = [{"set": v["sets"][0], "parte": v["w"] / d["w"]} for v in vs if v["w"] / d["w"] >= self.VAR_MIN - 1e-9][: self.VAR_MAX]
            # nombre de cada variante: su objeto; si dos llevan el mismo, también la naturaleza (y si no basta, la habilidad)
            item = lambda st: st.get("item") or "sin objeto"
            for v in variantes:
                st = v["set"]
                iguales = [w["set"] for w in variantes if item(w["set"]) == item(st)]
                et = item(st)
                if len(iguales) > 1:
                    et += f", {st.get('nature') or ''}"
                    if sum(1 for w in iguales if (w.get("nature") or "") == (st.get("nature") or "")) > 1:
                        et += f", {st.get('ability') or ''}"
                v["etiqueta"] = et
            out[base] = {"set": vs[0]["sets"][0], "pct": round(100 * d["w"] / (total or 1)), "n": d["n"],
                         "varPct": round(100 * vs[0]["w"] / d["w"]), "scarfPct": round(100 * scarf / d["w"]),
                         "sets": [x for v in vs for x in v["sets"]],
                         "variantes": variantes or [{"set": vs[0]["sets"][0], "parte": 1.0}]}
        self._meta_cache = (firma, out)
        return out

    # habilidades que cambian la velocidad en combate: (texto, multiplicador)
    VEL_COND = {"Unburden": ("Liviano activado", 2), "Swift Swim": ("con lluvia", 2), "Chlorophyll": ("con sol", 2),
                "Sand Rush": ("con arena", 2), "Slush Rush": ("con nieve", 2), "Surge Surfer": ("con Campo Eléctrico", 2),
                "Speed Boost": ("tras +1 de Impulso", 1.5), "Quick Feet": ("con estado alterado", 1.5)}

    @staticmethod
    def _base_mov(mv) -> str:
        if isinstance(mv, dict):
            mv = mv.get("id") or mv.get("name") or ""
        return re.sub(r"[^a-z0-9]", "", str(mv).lower())

    @staticmethod
    def _mas_comun(sets):
        cuenta: Dict[str, List[Dict[str, Any]]] = {}
        for x in sets:
            cuenta.setdefault(x.get("nature") or "", []).append(x)
        return max(cuenta.values(), key=len)[0]

    def consulta_velocidades(self, my_team: str) -> Dict[str, Any]:
        meta = self._sets_meta()
        ours = self._read_team(my_team) if my_team else []
        orden = sorted(meta, key=lambda b: -meta[b]["n"])
        theirs, info, conds = [], [], []
        for b in orden:
            m = meta[b]
            sets = m["sets"]
            theirs.append(m["set"]); conds.append(None); info.append({"base": b, "pct": m["pct"]})
            # con Choice Scarf: en cuanto lo lleve más de un equipo (o 1 de cada 10), con su naturaleza más usada
            sc = [x for x in sets if (x.get("item") or "").lower() == "choice scarf"]
            if sc and (m["set"].get("item") or "").lower() != "choice scarf" and (len(sc) >= 2 or len(sc) * 10 >= len(sets)):
                theirs.append(self._mas_comun(sc)); conds.append(None)
                info.append({"base": b, "pct": m["pct"], "condPct": round(100 * len(sc) / len(sets))})
            # habilidades de velocidad (Liviano de Sneasler, Nado Rápido…): si la lleva 1 de cada 5 o más
            for hab, (txt, k) in self.VEL_COND.items():
                con = [x for x in sets if (x.get("ability") or "") == hab]
                if con and (len(con) * 5 >= len(sets) or len(con) >= 3):
                    theirs.append(self._mas_comun(con)); conds.append({"label": txt, "mult": k})
                    info.append({"base": b, "pct": m["pct"], "condPct": round(100 * len(con) / len(sets))})
            # v71: los que llevan Viento Afín (con su propio Viento Afín, x2): si lo lleva 1 de cada 5 o más
            con = [x for x in sets if any(self._base_mov(mv) == "tailwind" for mv in x.get("moves") or [])]
            if con and (len(con) * 5 >= len(sets) or len(con) >= 3):
                theirs.append(self._mas_comun(con)); conds.append({"label": "Viento Afín", "mult": 2, "mega": True})
                info.append({"base": b, "pct": m["pct"], "condPct": round(100 * len(con) / len(sets))})
        extra = []
        for st in ours:
            c = self.VEL_COND.get(st.get("ability") or "")
            if c:
                extra.append((st, {"label": c[0], "mult": c[1]}))
            if any(self._base_mov(mv) == "tailwind" for mv in st.get("moves") or []):
                extra.append((st, {"label": "Viento Afín", "mult": 2, "mega": True}))
        with self.lock:
            rows = self.pool.main.call("speed_tiers", ours=ours + [x for x, _ in extra],
                                       oursCond=[None] * len(ours) + [c for _, c in extra],
                                       theirs=theirs, theirsCond=conds)["rows"]
        for r in rows:
            if r["side"] == "theirs":
                r.update(info[r["idx"]])
        return {"rows": rows, "equipos": len([t for t in self.team_files() if t["grupo"] != "mios"])}

    def consulta_lista(self, my_team: str) -> Dict[str, Any]:
        """Lo que se puede elegir en la calculadora: tus 6 y las especies del meta (con su set más usado)."""
        meta = self._sets_meta()
        ours = self._read_team(my_team) if my_team else []
        with self.lock:
            cards = self.pool.main.call("sheet", team=ours, mine=True) if ours else []
            mc = self.pool.main.call("sheet", team=[meta[b]["set"] for b in meta], mine=False) if meta else []
        lista = [{"base": b, "pct": meta[b]["pct"], "varPct": meta[b]["varPct"], "card": c} for b, c in zip(meta, mc)]
        lista.sort(key=lambda x: -x["pct"])
        return {"mios": cards, "meta": lista}

    def consulta_calc(self, body: Dict[str, Any]) -> Dict[str, Any]:
        def lado(x):
            if x.get("lado") == "mio":
                return self._read_team(body.get("team") or "")[int(x.get("i", 0))], False
            m = self._sets_meta().get(self._base(x.get("especie") or ""))
            if not m:
                raise ValueError("No encuentro ese Pokémon en los equipos de la regulación")
            if x.get("item"):          # v75: la variante que enseña «Cuidado con» (por su nombre, o por su objeto)
                vs = m.get("variantes") or []
                v = next((v["set"] for v in vs if v.get("etiqueta") == x["item"]), None) or \
                    next((v["set"] for v in vs if (v["set"].get("item") or "sin objeto") == x["item"]), None)
                if v:
                    return v, True
            return m["set"], True
        a, av = lado(body.get("atk") or {})
        d, dv = lado(body.get("def") or {})
        clima = body.get("clima") if body.get("clima") in ("auto", "none", "sun", "rain", "sand", "snow") else "auto"
        with self.lock:
            return self.pool.main.call("calc_rango", attacker=a, defender=d, atkVar=av, defVar=dv,
                                       atkMega=bool(body.get("atkMega")), defMega=bool(body.get("defMega")),
                                       weather=clima, intim=bool(body.get("intim")), helpingHand=bool(body.get("mano")),
                                       spread=(False if body.get("spread") is False else None))

    # ------------------------------------------------------------------ cálculo del team preview
    @staticmethod
    def _por_rival(v, i, r):
        """(victorias, margen) de una tanda contra un lead del rival. Se busca por su pareja: así sirve aunque el
        Bo3 reordene los leads. Los repasos de antes de la v45 sólo tienen la lista, en el orden de entonces."""
        por = v.get("por")
        if por and _k(r["pair"]) in por:
            return por[_k(r["pair"])]
        return v["wr"][i], v["margin"][i]

    @staticmethod
    def _juego_ref(R, tandas):
        """Media de varias tandas: (victorias, valor de partida) ponderados por lo que suele traer el rival."""
        ws, gs = [], []
        for v in tandas:
            w = sum(r["p"] * v["por"][_k(r["pair"])][0] for r in R)
            m = sum(r["p"] * v["por"][_k(r["pair"])][1] for r in R)
            ws.append(w)
            gs.append(0.5 * (2 * w - 1) + 0.5 * m)
        return sum(ws) / len(ws), sum(gs) / len(gs)

    @staticmethod
    def _orden(setup, S, L) -> List[int]:
        """Tus 4 con ese lead delante (los de atrás, en el orden de siempre de ese grupo)."""
        base = next((b["order"] for b in setup["bring"] if _k(b["set"]) == _k(S)), list(S))
        return list(L) + [x for x in base if x not in L]

    def _ceder_preview(self, entry) -> None:
        """Un team preview preparado en segundo plano se aparta mientras esperas otra cosa (o calculas otro)."""
        with self._fg_cv:
            while entry.get("fondo") and not entry["cancel"] and (self._fg > 0 or self._pv_activos > 0):
                self._fg_cv.wait(1.0)

    def _trabajar(self, entry, tasks) -> None:
        """Reparte las tareas entre los motores. Guarda las partidas por pareja del rival."""
        engines = self.pool.engines
        n = len(engines)
        K, seeds = 6, 4
        R = entry["setup"]["rivalLeads"]
        games = [max(6, round(self.PV_PARTIDAS * r["p"])) for r in R]
        rivals = [r["order"] for r in R]
        errores = []

        def por(v):
            return {_k(r["pair"]): [v["wr"][0][i], v["margin"][0][i]] for i, r in enumerate(R)}

        def work(eng, chunk):
            try:
                for t in chunk:
                    self._ceder_preview(entry)
                    if entry["cancel"]:
                        return
                    if t[0] == "roll":
                        _, sk, order = t
                        v = eng.call("bring_rollouts", ours=entry["ours"], theirs=entry["theirs"], selections=[order],
                                     rivals=rivals, games=games, seed0=17)
                        entry["rolls"][sk] = {"wr": v["wr"][0], "margin": v["margin"][0], "order": order, "por": por(v)}
                        entry["done"] += self.ROLL_WEIGHT
                    elif t[0] == "ref":
                        _, ok, order, seed = t
                        v = eng.call("bring_rollouts", ours=entry["ours"], theirs=entry["theirs"], selections=[order],
                                     rivals=rivals, games=games, seed0=seed)
                        entry["ref"].setdefault(ok, {})[seed] = {"por": por(v)}
                        entry["done"] += self.ROLL_WEIGHT
                    else:
                        _, mk, rk, mo, ro = t
                        v = eng.call("lead_value", ours=entry["ours"], theirs=entry["theirs"], oursOrder=mo, theirsOrder=ro,
                                     K=K, Kopp=K, seeds=seeds)
                        entry["vals"].setdefault(mk, {})[rk] = v["value"]
                        entry["done"] += 1
            except Exception as e:
                errores.append(e)
        hilos = [threading.Thread(target=work, args=(engines[i], tasks[i::n]), daemon=True) for i in range(n)]
        for h in hilos:
            h.start()
        for h in hilos:
            h.join()
        if errores:
            raise errores[0]

    def _tareas_ref(self, entry, opciones) -> List[Any]:
        """Las tandas que faltan para afinar esas opciones (la 1.ª, si su lead es el de siempre, ya está hecha)."""
        setup, tareas = entry["setup"], []
        for o in opciones:
            ok, order = f"{o['sk']}|{o['lk']}", self._orden(setup, o["S"], o["L"])
            hechas = entry["ref"].setdefault(ok, {})
            for seed in self.REF_SEMILLAS:
                if seed in hechas:
                    continue
                base = entry["rolls"].get(o["sk"])
                if seed == 17 and base and base.get("por") and list(base.get("order") or []) == order:
                    hechas[seed] = {"por": base["por"]}
                    continue
                tareas.append(("ref", ok, order, seed))
        return tareas

    def _compute_preview(self, entry: Dict[str, Any], tasks) -> None:
        """1) el turno 1 de cada lead y una tanda de partidas por grupo de 4; 2) mientras piensas, más tandas para
        las mejores opciones, cada una con su lead (para que la nota no dependa de una tanda con suerte)."""
        primer_plano = not entry.get("fondo")
        if primer_plano:
            with self._fg_cv:
                self._pv_activos += 1
        try:
            self._trabajar(entry, tasks)
        except Exception as e:
            entry["error"] = str(e).splitlines()[0][:300]
        finally:
            entry["event"].set()
        try:
            if not entry["error"] and not entry["cancel"]:
                sc = self._selection_scores(entry["setup"], entry["vals"], entry["rolls"])
                top = sc["options"][:self.REF_TOP]
                tareas = self._tareas_ref(entry, top)
                entry["done"] += self.REF_TOP * len(self.REF_SEMILLAS) * self.ROLL_WEIGHT - len(tareas) * self.ROLL_WEIGHT
                self._trabajar(entry, tareas)
        except Exception:
            pass                                    # si falla, la nota se calcula como antes
        finally:
            entry["done"] = entry["total"]
            entry["ref_event"].set()
            if primer_plano:
                with self._fg_cv:
                    self._pv_activos -= 1
                    self._fg_cv.notify_all()
        # el siguiente, mientras haces éste (no en repasos ni en el Bo3, ni si ya era uno preparado)
        if not entry.get("review_id") and not entry.get("bo3_game") and entry.get("pedido") is not None \
                and not entry.get("fondo") and not entry["cancel"] and not entry["error"]:
            threading.Thread(target=self._preparar_preview, args=(entry["my_team"], entry["pedido"], entry["realistic"]),
                             daemon=True).start()

    def preview_progress(self, pid: str) -> Dict[str, Any]:
        e = self.positions.get(pid)
        if not e or e.get("kind") != "preview":
            return {"done": 0, "total": 0}
        return {"done": e["done"], "total": e["total"], "ready": e.get("ref_event", e["event"]).is_set()}

    def preview_eval(self, pid: str, pair: List[int]) -> Dict[str, Any]:
        e = self.positions.get(pid)
        if not e or e.get("kind") != "preview":
            raise ValueError("Ejercicio caducado; pide uno nuevo")
        if len(pair) == 4 and len(set(pair)) == 4:
            return self._preview_eval_full(e, [int(x) for x in pair])
        if len(set(pair)) != 2:
            raise ValueError("Elige 4 Pokémon: los 2 primeros son tu lead")
        secs = time.time() - e["t0"]
        e["event"].wait(600)
        if e["error"]:
            raise ValueError(e["error"])
        setup, vals = e["setup"], e["vals"]
        R = setup["rivalLeads"]
        T = setup["table"]
        scores, severe = {}, {}
        for p in setup["myPairs"]:
            k = _k(p["pair"])
            scores[k] = sum(r["p"] * vals[k][_k(r["pair"])] for r in R)
            severe[k] = sum(r["p"] * sum(1 for f in r["pair"] for m in p["pair"] if T["thr"][m][f] >= 0.5) for r in R)
        mine = _k(pair)
        best = max(scores, key=scores.get)
        loss = max(0.0, scores[best] - scores[mine])
        pts = round(100 * max(0.0, 1 - loss / 0.4))
        if loss < 0.03:
            verdict, pts, tone = "Lead correcto: de los mejores contra este rival", max(pts, 90), "good"
        elif loss < 0.10:
            verdict, tone = "Lead aceptable: algo peor que el mejor", "ok"
        else:
            verdict, tone = "Lead mejorable", "bad"
        O, Th = setup["ours"], setup["theirs"]
        nm = lambda k: " + ".join(O[int(i)]["name"] for i in k.split("-"))
        # detalle del turno 1 contra su lead más probable: mejor lead y el tuyo (en paralelo)
        top = setup["rivalLeads"][0]
        order_of = {_k(p["pair"]): p["order"] for p in setup["myPairs"]}
        if "details" not in e:
            e["details"] = {}
        need = [k for k in {best, mine} if k not in e["details"]]
        engs = self.pool.engines
        futs = {k: self.pool.exec.submit(engs[i % len(engs)].call, "lead_detail", ours=e["ours"], theirs=e["theirs"],
                                         oursOrder=order_of[k], theirsOrder=top["order"],
                                         K=6, Kopp=6, seeds=4)
                for i, k in enumerate(need)}
        for k, f in futs.items():
            try:
                e["details"][k] = f.result()
            except Exception:
                e["details"][k] = None
        try:
            why_best = explain_best(setup, scores, severe, mine, best, e["details"].get(best), e["details"].get(mine))
        except Exception as ex:
            why_best = [f"(No pude generar la explicación del mejor lead: {ex})"]
        try:
            why = explain_preview(setup, vals, scores, mine, best, severe)
        except Exception as ex:
            why = [f"(No pude generar la explicación: {ex})"]
        ranking = sorted(({"label": nm(k), "pair": [int(i) for i in k.split("-")], "q": round(v, 3),
                           "severe": round(severe[k], 1), "mine": k == mine, "best": k == best} for k, v in scores.items()),
                         key=lambda o: -o["q"])
        rival_rows = [{"label": " + ".join(Th[i]["name"] for i in r["pair"]), "pair": r["pair"], "p": r["p"],
                       "tags": r["tags"], "mine": round(vals[mine][_k(r["pair"])], 3),
                       "best": round(vals[best][_k(r["pair"])], 3)} for r in R]
        best_order = next(p["order"] for p in setup["myPairs"] if _k(p["pair"]) == best)
        self._log("preview", e["rival"], nm(mine), nm(best), pts, loss, secs)
        review = self._after_eval({**e, "ours": e["orig_ours"], "theirs": e["orig_theirs"]}, tone, nm(mine), nm(best), loss,
                                  {"tipo": "preview", "setup": setup, "vals": vals})
        if e.get("review_id") and review is not None:
            e["review_done"] = True
        return {"review": review, "realistic": e.get("realistic", False),
                "verdict": verdict, "tone": tone, "points": pts, "loss": round(loss, 3), "seconds": round(secs),
                "ranking": ranking, "rivalLeads": rival_rows, "why": why, "whyBest": why_best,
                "bestLabel": nm(best), "best": [int(i) for i in best.split("-")],
                "bestBack": best_order[2:], "value": round(scores[mine], 3)}

    # pesos de la selección de 4: turno 1, partidas simuladas, cobertura 1 contra 1.
    # v66: en 659 partidas reales sólo las simuladas se separan algo del azar (55 de cada 100; turno 1, 52;
    # cobertura, 54). El turno 1 queda sólo para desempatar el lead entre opciones con los mismos 4.
    SEL_W = (0.05, 1.0, 0.0)
    REAL_POR_SIM = 1 / 7      # 35 puntos de victorias simuladas ≈ 5 de victorias reales

    # v68: la nota del team preview sale sólo del riesgo de la selección (explicar.riesgo). Las partidas simuladas
    # quedan como una línea de información. 1 punto de riesgo ≈ un rival sin respuesta más que con la mejor opción.
    TP_CORRECTA, TP_ACEPTABLE, TP_ESCALA = 0.5, 1.0, 2.5

    @classmethod
    def _franja_tp(cls, loss: float) -> tuple:
        """(veredicto, tono, puntos, pérdida) para una pérdida de riesgo frente a la opción de menos riesgo."""
        loss = max(0.0, loss)
        pts = round(100 * max(0.0, 1 - loss / cls.TP_ESCALA))
        if loss < cls.TP_CORRECTA:
            return "Selección correcta: de las de menos riesgo contra este rival", "good", max(pts, 90), loss
        if loss < cls.TP_ACEPTABLE:
            return "Selección aceptable: algo más arriesgada que la mejor", "ok", pts, loss
        return "Selección mejorable: bastante más arriesgada que la mejor", "bad", pts, loss

    @staticmethod
    def _clave_riesgo(cover, leadv):
        """Orden de las opciones: menos riesgo → mejor cobertura 1 contra 1 → mejor turno 1."""
        return lambda o: (round(o["riesgo"], 6), -cover[o["sk"]], -leadv[o["lk"]])

    @classmethod
    def _dificultad_tp(cls, losses) -> int:
        """Lo difícil que es acertar: cuántas de las 90 opciones son correctas (1 → 2000; 21 o más → 1000)."""
        n = sum(1 for x in losses if x < cls.TP_CORRECTA)
        return round(2000 - 1000 * min(1.0, max(0, n - 1) / 20))

    @staticmethod
    def _riesgos(setup, options, presence) -> None:
        """Deja en cada opción su riesgo («riesgo») y el detalle («rr»)."""
        tb, R = setup["table"], setup["rivalLeads"]
        for o in options:
            o["rr"] = riesgo_tp(tb, o["S"], o["L"], presence, R)
            o["riesgo"] = o["rr"]["total"]

    @classmethod
    def _selection_scores(cls, setup, vals, rolls) -> Dict[str, Any]:
        """Puntúa las 90 opciones (4 de 6 × lead) contra lo que suele traer el rival."""
        R, Th = setup["rivalLeads"], setup["theirs"]
        leadv = {k: sum(r["p"] * vals[k][_k(r["pair"])] for r in R) for k in vals}
        winp = {k: sum(r["p"] * cls._por_rival(v, i, r)[0] for i, r in enumerate(R)) for k, v in rolls.items()}
        # partida: victorias y margen final de las partidas simuladas (el margen reduce el ruido)
        game = {k: 0.5 * (2 * winp[k] - 1) + 0.5 * sum(r["p"] * cls._por_rival(v, i, r)[1] for i, r in enumerate(R))
                for k, v in rolls.items()}
        D = duel_matrix(setup["table"])
        presence = [sum(r["p"] for r in R if j in r["order"]) for j in range(len(Th))]
        pw = sum(presence) or 1.0
        # cobertura 1 contra 1: lo bien que responde tu mejor Pokémon a cada uno de los que suele traer.
        # v64: si en los 4 van dos con piedra, sólo uno megaevoluciona: se prueba cada opción y vale la mejor
        tb = setup["table"]
        holders = tb.get("holders") or []
        Db = duel_matrix({**tb, **tb["base"]}) if tb.get("base") and any(holders) else None

        def cubre(S):
            opciones = [i for i in S if Db and holders[i]] or [-1]
            return max(sum(p * max((Db if (Db and holders[i] and i != m) else D)[i][j]["v"] for i in S)
                           for j, p in enumerate(presence)) / pw for m in opciones)
        cover = {_k(b["set"]): cubre(b["set"]) for b in setup["bring"]}
        wl, wg, wc = cls.SEL_W
        options = []
        for b in setup["bring"]:
            S = b["set"]
            sk = _k(S)
            for a in range(4):
                for c in range(a + 1, 4):
                    L = [S[a], S[c]]
                    lk = _k(L)
                    options.append({"S": S, "L": L, "sk": sk, "lk": lk, "total": wl * leadv[lk] + wg * game[sk] + wc * cover[sk]})
        options.sort(key=lambda o: -o["total"])
        return {"options": options, "leadv": leadv, "winp": winp, "game": game, "cover": cover, "D": D, "presence": presence}

    @classmethod
    def _afinar(cls, options, leadv, cover, winp, game, R, ref, mine):
        """La nota con las tandas afinadas: las opciones con todas sus tandas (cada una con su lead) usan la media;
        la mejor se elige entre ellas. Sin tandas afinadas queda como antes (una tanda por grupo de 4).
        Devuelve (mejor, la tuya, pérdida) y deja en cada opción su «win», «game» y «total»."""
        wl, wg, wc = cls.SEL_W
        for o in options:
            res = ref.get(f"{o['sk']}|{o['lk']}") or {}
            if len(res) >= len(cls.REF_SEMILLAS):
                o["win"], o["game"] = cls._juego_ref(R, list(res.values()))
                o["total"] = wl * leadv[o["lk"]] + wg * o["game"] + wc * cover[o["sk"]]
                o["fino"] = True
            else:
                o["win"], o["game"] = winp[o["sk"]], game[o["sk"]]
        options.sort(key=lambda o: -o["total"])
        cands = cls._candidatas(options, mine)
        best = max(cands, key=lambda o: o["total"])
        return best, mine, max(0.0, best["total"] - mine["total"])

    @staticmethod
    def _candidatas(options, mine):
        """Las opciones que compiten por la mejor: las afinadas (más la tuya) si las hay; si no, todas."""
        finos = [o for o in options if o.get("fino") and o is not mine]
        return finos + [mine] if mine.get("fino") and finos else options

    def _afinar_la_tuya(self, e, mine) -> None:
        """Las tandas que falten de tu selección, con tu lead. Se piden en cuanto eliges tus 4 (preview_hint), así
        que al confirmar normalmente ya están; si no, se terminan entonces (unos segundos)."""
        with e.setdefault("ref_lock", threading.Lock()):
            tareas = self._tareas_ref(e, [mine])
            if not tareas:
                return
            try:
                with self._primer_plano():
                    self._trabajar(e, tareas)
            except Exception:
                pass

    def _detalles_lead(self, e, keys) -> None:
        """El detalle del turno 1 (para el «por qué») de esos leads contra el lead más probable del rival."""
        setup = e["setup"]
        top = setup["rivalLeads"][0]
        order_of = {_k(p["pair"]): p["order"] for p in setup["myPairs"]}
        with e.setdefault("det_lock", threading.Lock()):
            e.setdefault("details", {})
            need = [k for k in dict.fromkeys(keys) if k not in e["details"]]
            engs = self.pool.engines
            futs = {k: self.pool.exec.submit(engs[i % len(engs)].call, "lead_detail", ours=e["ours"], theirs=e["theirs"],
                                             oursOrder=order_of[k], theirsOrder=top["order"], K=6, Kopp=6, seeds=4)
                    for i, k in enumerate(need)}
            for k, f in futs.items():
                try:
                    e["details"][k] = f.result()
                except Exception:
                    e["details"][k] = None

    def preview_hint(self, pid: str, sel: List[int]) -> Dict[str, Any]:
        """Ya has elegido tus 4 (aún sin confirmar): se simula tu selección con tu lead mientras te lo piensas."""
        e = self.positions.get(pid)
        if not e or e.get("kind") != "preview" or len(sel) != 4 or len(set(sel)) != 4:
            return {"ok": False}

        def run():
            e["event"].wait(900)
            if e["error"] or e["cancel"]:
                return
            sc = self._selection_scores(e["setup"], e["vals"], e["rolls"])
            mS, mL = sorted(sel), sel[:2]
            o = next((o for o in sc["options"] if o["sk"] == _k(mS) and o["lk"] == _k(mL)), None)
            if not o:
                return
            self._afinar_la_tuya(e, o)
            with self._primer_plano():         # v68: el detalle de «El lead» (turno 1, información)
                self._detalles_lead(e, [self._t1_mejor(sc["leadv"], mS), o["lk"]])
        threading.Thread(target=run, daemon=True).start()
        return {"ok": True}

    def _resumen_preview(self, tone, mine, best, O, Th, best_label) -> List[str]:
        """v68: como mucho 3 líneas: la recomendada y los agujeros que más riesgo te añaden frente a ella."""
        lineas = explicar_riesgo(mine["rr"], best["rr"], O, Th, tone)
        if tone == "good" or mine is best:
            return lineas
        return [f"{'Algo menos arriesgada' if tone == 'ok' else 'Menos arriesgada'}: **{best_label}**."] + lineas

    @staticmethod
    def _t1_mejor(leadv, S) -> str:
        """El lead de tus 4 que mejor sale en el turno 1 simulado (sólo información, pestaña «El lead»)."""
        return max((_k([S[a], S[c]]) for a in range(4) for c in range(a + 1, 4)), key=lambda k: leadv[k])

    def _preview_eval_full(self, e, sel: List[int]) -> Dict[str, Any]:
        """Team preview completo: tus 4 y tu lead contra lo que suele traer el rival.
        v68: la nota sale sólo del riesgo (explicar.riesgo); las partidas simuladas son información."""
        secs = time.time() - e["t0"]
        e["event"].wait(900)
        if e["error"]:
            raise ValueError(e["error"])
        setup, vals, rolls = e["setup"], e["vals"], e["rolls"]
        R, O, Th = setup["rivalLeads"], setup["ours"], setup["theirs"]
        sc = self._selection_scores(setup, vals, rolls)
        options, leadv, winp, game, cover, D, presence = (sc[k] for k in ("options", "leadv", "winp", "game", "cover", "D", "presence"))
        mS, mL = sorted(sel), sel[:2]
        mine = next(o for o in options if o["sk"] == _k(mS) and o["lk"] == _k(mL))
        e.get("ref_event", e["event"]).wait(300)       # lo que se afinaba mientras pensabas (partidas, información)
        self._afinar_la_tuya(e, mine)
        self._afinar(options, leadv, cover, winp, game, R, e.get("ref") or {}, mine)
        # la nota: el riesgo de cada una de las 90 opciones
        self._riesgos(setup, options, presence)
        options.sort(key=self._clave_riesgo(cover, leadv))
        best = options[0]
        if round(mine["riesgo"], 6) <= round(best["riesgo"], 6):
            best = mine                          # empatas en riesgo con la de menos: la tuya es la recomendada
        misma = best is mine
        loss = max(0.0, mine["riesgo"] - best["riesgo"])
        verdict, tone, pts, _ = self._franja_tp(loss)
        names = lambda idx: " + ".join(O[i]["name"] for i in idx)
        label = lambda o: f"{names(o['L'])} · atrás {', '.join(O[i]['name'] for i in o['S'] if i not in o['L'])}"
        try:
            why = explicar_riesgo_detalle(mine["rr"], best["rr"], O, Th, misma, label(best))
        except Exception as ex:
            why = [f"(No pude generar la explicación: {ex})"]
        # «El lead»: el turno 1 simulado de tu lead frente al mejor de tus 4 en el turno 1 (información)
        t1 = self._t1_mejor(leadv, mS)
        severe = {k: sum(r["p"] * sum(1 for f in r["pair"] for m in [int(x) for x in k.split("-")]
                                      if setup["table"]["thr"][m][f] >= 0.5) for r in R) for k in leadv}
        self._detalles_lead(e, [t1, mine["lk"]])
        try:
            why_lead = ["_Información del turno 1 simulado: no cuenta en la nota._"] + (
                explain_best(setup, leadv, severe, mine["lk"], t1, e["details"].get(t1), e["details"].get(mine["lk"]))
                if mine["lk"] != t1 else explain_preview(setup, vals, leadv, mine["lk"], t1, severe))
        except Exception as ex:
            why_lead = [f"(No pude generar la explicación del lead: {ex})"]
        ranking = []
        for i, o in enumerate(options):
            if i < 10 or o is mine or o is best:
                ranking.append({"rank": i + 1, "label": label(o), "riesgo": round(o["riesgo"], 2), "lead": round(leadv[o["lk"]], 3),
                                "win": round(o["win"], 3), "cover": round(cover[o["sk"]], 3), "q": round(-o["riesgo"], 3),
                                "mine": o is mine, "best": o is best, "sel": o["L"] + [x for x in o["S"] if x not in o["L"]]})
        weak_m = selection_weaknesses(D, mS, presence)
        weak_b = selection_weaknesses(D, best["S"], presence)
        def win_rival(o, n, r):          # contra ese lead del rival: la media de las tandas afinadas, si las hay
            res = (e.get("ref") or {}).get(f"{o['sk']}|{o['lk']}") or {}
            if o.get("fino") and res:
                return sum(v["por"][_k(r["pair"])][0] for v in res.values()) / len(res)
            return self._por_rival(rolls[o["sk"]], n, r)[0]
        rival_rows = [{"label": " + ".join(Th[i]["name"] for i in r["pair"]), "pair": r["pair"], "p": r["p"], "tags": r["tags"],
                       "back": [i for i in r["order"] if i not in r["pair"]],
                       "mine": round(vals[mine["lk"]][_k(r["pair"])], 3), "best": round(vals[best["lk"]][_k(r["pair"])], 3),
                       "winMine": round(win_rival(mine, n, r), 3), "winBest": round(win_rival(best, n, r), 3)}
                      for n, r in enumerate(R)]
        resumen = self._resumen_preview(tone, mine, best, O, Th, label(best))
        self._log("preview", e["rival"], label(mine), label(best), pts, loss, secs)
        sel_n = [O[i]["name"] for i in mL + [x for x in mS if x not in mL]]
        best_n = [O[i]["name"] for i in best["L"] + [x for x in best["S"] if x not in best["L"]]]
        if not e.get("review_id"):
            self._tp_guardar(e, sel_n, best_n, mine["win"], best["win"], pts, tone, mine["riesgo"], best["riesgo"])
        rating = None
        if not e.get("review_id") and not e.get("rated"):
            e["rated"] = True
            rating = self.rating.update("preview", self._dificultad_tp([o["riesgo"] - options[0]["riesgo"] for o in options]), pts)
        review = self._after_eval({**e, "ours": e["orig_ours"], "theirs": e["orig_theirs"]}, tone, label(mine), label(best), loss,
                                  {"tipo": "preview", "setup": setup, "vals": vals, "rolls": rolls, "ref": e.get("ref")})
        if e.get("review_id") and review is not None:
            e["review_done"] = True
        riesgo_out = {"mine": lineas_riesgo(mine["rr"], Th), "best": lineas_riesgo(best["rr"], Th)}
        # para «No me convence»: lo justo para recalcular el caso con otros criterios
        e["tp_ultima"] = {"sel": sel_n, "best": best_n, "loss": round(loss, 3), "tone": tone, "pts": pts, "riesgo": riesgo_out}
        return {"full": True, "rating": rating, "review": review, "realistic": e.get("realistic", False),
                "verdict": verdict, "tone": tone, "points": pts,
                "loss": round(loss, 3), "seconds": round(secs), "value": round(-mine["riesgo"], 3),
                "why": why, "whyLead": why_lead, "resumen": resumen, "ranking": ranking, "rivalLeads": rival_rows,
                "best": best["L"] + [x for x in best["S"] if x not in best["L"]], "bestLabel": label(best),
                "riesgo": riesgo_out, "puedeDudar": not e.get("review_id"),
                "simInfo": {"mine": round(mine["win"], 3), "best": round(best["win"], 3),
                            "comparable": bool(best.get("fino")) == bool(mine.get("fino")),
                            "tandas": len(self.REF_SEMILLAS) if mine.get("fino") else 1},
                "mine": {"lead": round(leadv[mine["lk"]], 3), "win": round(mine["win"], 3), "cover": round(cover[mine["sk"]], 3),
                         "riesgo": round(mine["riesgo"], 2)},
                "bestStats": {"lead": round(leadv[best["lk"]], 3), "win": round(best["win"], 3), "cover": round(cover[best["sk"]], 3),
                              "riesgo": round(best["riesgo"], 2)},
                "tandas": len(self.REF_SEMILLAS) if mine.get("fino") else 1,
                "matrix": {"d": [[{"v": c["v"], "hu": c["hu"], "ht": c["ht"], "spd": c["spd"], "off": c["off"], "thr": c["thr"]}
                                  for c in row] for row in D], "presence": [round(p, 3) for p in presence],
                           "moves": setup["table"].get("moves"), "tmoves": setup["table"].get("tmoves")},
                "weak": {"mine": [{"j": w["j"], "p": round(w["p"], 3), "beats": w["beats"]} for w in weak_m],
                         "best": [{"j": w["j"], "p": round(w["p"], 3), "beats": w["beats"]} for w in weak_b]}}

    # ------------------------------------------------------------------ «No me convence» en el team preview (v68)
    def duda_tp(self, pid: str, nota: str = "") -> Dict[str, Any]:
        """Guarda un team preview cuya nota no te convenció, con el setup para recalcularlo con otros criterios."""
        e = self.positions.get(pid)
        if not e or e.get("kind") != "preview":
            raise ValueError("Ejercicio caducado")
        u = e.get("tp_ultima")
        if not u:
            raise ValueError("Primero confirma tu selección")
        f = self.logs / "dudas_tp.json"
        with self._tp_lock:
            try:
                h = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                h = []
            if not e.get("duda_tp"):
                h.append({"fecha": time.strftime("%Y-%m-%d %H:%M"), "reg": REG.id, "team": e.get("my_team"),
                          "rival_file": e.get("rival_file"), "rival": e.get("rival"), **u, "nota": (nota or "")[:500],
                          "setup": e["setup"]})
                e["duda_tp"] = True
            elif nota:
                h[-1]["nota"] = (nota or "")[:500]
            tmp = f.with_suffix(".tmp")
            tmp.write_text(json.dumps(h[-200:], ensure_ascii=False), encoding="utf-8")
            tmp.replace(f)
        return {"ok": True, "n": len(h)}

    def session_save(self, body: Dict[str, Any]) -> Dict[str, Any]:
        with open(self.logs / "sesiones.csv", "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if f.tell() == 0:
                w.writerow(["fecha", "duracion", "minutos", "incompleta", "bloques", "fallos", "d_tactico", "d_preview"])
            w.writerow([time.strftime("%Y-%m-%d %H:%M"), body.get("len", ""), body.get("minutes", 0), int(bool(body.get("early"))),
                        " · ".join(f"{b.get('kind')} {b.get('n')} ({b.get('score')})" for b in body.get("blocks", [])),
                        body.get("errors", 0), body.get("dTactico", 0), body.get("dPreview", 0)])
        return {"ok": True}

    def progress(self) -> Dict[str, Any]:
        """Evolución semana a semana: rating, puntos, categorías y quiz."""
        import datetime as dt

        def rows(name):
            f = self.logs / name
            return list(csv.DictReader(open(f, encoding="utf-8"))) if f.exists() else []

        def week(date: str) -> str:
            d = dt.date.fromisoformat(date[:10])
            return (d - dt.timedelta(days=d.weekday())).isoformat()   # lunes de esa semana

        today = dt.date.today()
        weeks = [(today - dt.timedelta(days=today.weekday()) - dt.timedelta(weeks=k)).isoformat() for k in range(11, -1, -1)]
        ej = rows("ejercicios.csv")
        per_week = []
        for w in weeks:
            rs = [r for r in ej if week(r["fecha"]) == w]
            pos = [r for r in rs if r["tipo"] != "preview"]
            pv = [r for r in rs if r["tipo"] == "preview"]
            avg = lambda xs: round(sum(float(r["puntos"]) for r in xs) / len(xs), 1) if xs else None
            per_week.append({"week": w, "n": len(rs), "pts": avg(pos), "npos": len(pos), "preview": avg(pv), "npv": len(pv)})
        ratings = {a: [{"t": h[0], "r": h[1], "d": h[2], "p": h[3]} for h in self.rating.data[a]["hist"][-400:]] for a in Rating.AREAS}
        ratings["general"] = [{"t": t, "r": round(r, 1)} for t, r in self.rating._serie_general()[-400:]]
        cats = rows("categorias.csv")
        cut_new = (today - dt.timedelta(days=28)).isoformat()
        cut_old = (today - dt.timedelta(days=56)).isoformat()
        cat_out = []
        for cat, label in CATEGORIAS.items():
            new = [r for r in cats if r["categoria"] == cat and r["fecha"][:10] >= cut_new]
            old = [r for r in cats if r["categoria"] == cat and cut_old <= r["fecha"][:10] < cut_new]
            pct = lambda xs: round(100 * sum(int(r["acierto"]) for r in xs) / len(xs)) if xs else None
            cat_out.append({"cat": cat, "label": label, "now": pct(new), "nNow": len(new), "before": pct(old), "nBefore": len(old)})
        qz = rows("velocidades.csv")
        quiz_w = []
        for w in weeks[-8:]:
            rs = [r for r in qz if week(r["fecha"]) == w]
            quiz_w.append({"week": w, "n": len(rs), "pct": round(100 * sum(int(r["correcto"]) for r in rs) / len(rs)) if rs else None})
        partidas = rows("partidas.csv")[-20:]
        sesiones = rows("sesiones.csv")[-12:]
        calib = None
        cf = REG.archivo(self.logs / "calibracion" / "ultima.json")
        if cf.exists():
            try:
                c = json.loads(cf.read_text(encoding="utf-8"))
                calib = {k: c.get(k) for k in ("fecha", "replays", "decisiones", "acuerdo", "aceptables", "perdida_media", "categorias", "juez", "banco", "historial")}
            except Exception:
                calib = None
        juez = None
        jf = ROOT / "engine" / "juez.json"
        if jf.exists():
            try:
                j = json.loads(jf.read_text(encoding="utf-8"))
                if j.get("fases"):          # v2: juez de siempre (peso «a») + correcciones, por fase
                    fases = {k: {"a": v.get("a"), "lambda": v.get("lambda"), "posiciones": v.get("posiciones"),
                                 "pesos": sorted(({"n": n, "w": w} for n, w in zip(j.get("names", []), v.get("w", [])) if abs(w) >= 0.01),
                                                 key=lambda x: -abs(x["w"]))}
                             for k, v in j["fases"].items()}
                    pesos = fases.get("medio", {}).get("pesos", [])
                else:
                    fases = None
                    pesos = sorted(({"n": n, "w": w} for n, w in zip(j.get("names", []), j.get("w", []))), key=lambda x: -abs(x["w"]))
                juez = {"activo": bool(j.get("activo")), "fecha": j.get("fecha"), "metricas": j.get("metricas"),
                        "pesos": pesos, "fases": fases, "regulacion": j.get("regulacion") or "mc"}
            except Exception:
                juez = None
        al_dia = {"regulacion": REG.nombre, "juez": bool(juez and juez["regulacion"] == REG.id), "calibrada": bool(calib)}
        return {"alDia": al_dia, "juez": juez, "weeks": per_week, "ratings": ratings, "summary": self.rating.summary(), "cats": cat_out, "quiz": quiz_w,
                "partidas": [{"fecha": r["fecha"], "rival": r["rival"], "precision": r["precision"],
                                          "resultado": r["resultado"]} for r in partidas],
                "total": len(ej), "calibracion": calib, "calibracion_limpio": self._calibracion_limpio(), "revision": self.revision_stats(), "experimentos": self._last_experiment(), "experiencia": self._last_experience(), "sesiones": [{"fecha": r["fecha"], "minutos": r["minutos"], "bloques": r["bloques"],
                                                 "fallos": r["fallos"], "dTactico": r["d_tactico"], "incompleta": r["incompleta"]} for r in sesiones]}

    def racha(self) -> Dict[str, Any]:
        """Días que has entrenado (ejercicios, preguntas de velocidades o sesiones): racha actual, la mejor, las
        sesiones de este mes y las últimas 4 semanas de lunes a domingo para el calendario de la portada."""
        import datetime as dt
        dias, sesiones_mes = set(), 0
        mes = time.strftime("%Y-%m")
        for nombre in ("ejercicios.csv", "velocidades.csv", "sesiones.csv"):
            f = self.logs / nombre
            if not f.exists():
                continue
            try:
                for r in csv.DictReader(open(f, encoding="utf-8")):
                    d = (r.get("fecha") or "")[:10]
                    if len(d) == 10:
                        dias.add(d)
                        if nombre == "sesiones.csv" and d.startswith(mes):
                            sesiones_mes += 1
            except Exception:
                continue
        hoy = dt.date.today()
        un_dia = dt.timedelta(days=1)
        d = hoy if hoy.isoformat() in dias else hoy - un_dia      # la racha sigue viva si entrenaste ayer
        actual = 0
        while d.isoformat() in dias:
            actual += 1
            d -= un_dia
        mejor, seguidos, prev = 0, 0, None
        for x in sorted(dias):
            dx = dt.date.fromisoformat(x)
            seguidos = seguidos + 1 if prev and dx - prev == un_dia else 1
            mejor, prev = max(mejor, seguidos), dx
        lunes = hoy - dt.timedelta(days=hoy.weekday() + 21)
        semanas = [[{"d": (lunes + dt.timedelta(days=7 * w + k)).isoformat(),
                     "ok": (lunes + dt.timedelta(days=7 * w + k)).isoformat() in dias,
                     "hoy": lunes + dt.timedelta(days=7 * w + k) == hoy,
                     "futuro": lunes + dt.timedelta(days=7 * w + k) > hoy} for k in range(7)] for w in range(4)]
        return {"actual": actual, "mejor": mejor, "sesionesMes": sesiones_mes, "semanas": semanas}

    def team_info(self, rel: str) -> Dict[str, Any]:
        """Los 6 de un equipo (para la portada)."""
        sets = self._read_team(rel)
        return {"pokemon": [x.get("species") or x.get("name") for x in sets]}

    def history(self) -> Dict[str, Any]:
        import datetime as dt
        hoy = dt.date.today()
        desde = (hoy - dt.timedelta(days=6)).isoformat()
        f = self.logs / "ejercicios.csv"
        try:
            fechas = [r["fecha"][:10] for r in csv.DictReader(open(f, encoding="utf-8"))] if f.exists() else []
        except Exception:
            fechas = []
        def legible(i):          # «Charizard-Y + Regidrago» en vez del nombre del archivo
            rf = str(i.get("rival_file") or "")
            if rf.startswith("teams/") and getattr(self, "nombres", None):
                try:
                    return self.nombres.de(ROOT / rf, mio=False)[0]
                except Exception:
                    pass
            return i.get("rival")
        errores = [{"tipo": i.get("tipo"), "rival": legible(i), "eleccion": i.get("eleccion"), "mejor": i.get("mejor"),
                    "fecha": (i.get("creado") or "")[:10]} for i in reversed(self.repaso._mios()[-3:])]
        extra = {"racha": self.racha(), "ratingHist": self.rating.general()["hist"], "errores": errores,
                 "hoy": sum(1 for d in fechas if d == hoy.isoformat()), "semana": sum(1 for d in fechas if d >= desde),
                 "quiz": self.quiz.stats() if getattr(self, "quiz", None) else None}
        if not f.exists():
            return {"n": 0, "repaso": self.repaso.stats(), "rating": self.rating.summary(), **extra}
        rows = list(csv.DictReader(open(f, encoding="utf-8")))
        if not rows:
            return {"n": 0, "repaso": self.repaso.stats(), "rating": self.rating.summary(), **extra}
        last = rows[-20:]
        avg = lambda rs: round(sum(float(r["puntos"]) for r in rs) / len(rs), 1) if rs else None
        return {"n": len(rows), "media": avg(rows), "ultimos20": avg(last), "repaso": self.repaso.stats(), "rating": self.rating.summary(),
                "porTipo": {k: avg([r for r in rows if r["tipo"] == k]) for k in ("lead", "medio", "final", "preview")}, **extra}


def make_handler(app: App):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def handle(self):
            try:
                super().handle()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass                        # el navegador cortó la conexión (cambiaste de página): nada que hacer

        def _send(self, code: int, body: bytes, ctype: str, cache: bool = False):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "max-age=604800" if cache else "no-store")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass                        # el navegador cerró antes (cambiaste de página): no es un fallo

        def _mismo_origen(self) -> bool:
            """Modo doble pantalla: sólo la propia app puede publicar el campo o mandar toques. Exigir JSON obliga a
            otra web a pasar por un preflight CORS (que no se concede), y un Origin ajeno se rechaza."""
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                return False
            origen = self.headers.get("Origin")
            puerto = self.server.server_address[1]
            return origen is None or origen in (f"http://127.0.0.1:{puerto}", f"http://localhost:{puerto}")

        def _json(self, obj, code=200):
            self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def do_GET(self):
            u = urlparse(self.path)
            if u.path in ("/", "/index.html", "/arriba", "/abajo"):
                self._send(200, (WEB / "index.html").read_bytes().replace(b"__REGULACION__", REG.nombre.encode("utf-8")),
                           "text/html; charset=utf-8")
            elif u.path.startswith("/js/") and re.fullmatch(r"/js/[\w-]+\.js", u.path):   # la interfaz, por partes
                f = WEB / "js" / u.path[4:]
                if f.is_file():
                    self._send(200, f.read_bytes(), "text/javascript; charset=utf-8")
                else:
                    self._send(404, b"no encontrado", "text/plain")
            elif u.path == "/fonts.css":
                self._send(200, (WEB / "fonts" / "fonts.css").read_bytes(), "text/css; charset=utf-8", cache=True)
            elif re.fullmatch(r"/fonts/[a-z0-9-]+\.woff2", u.path) and (WEB / u.path.lstrip("/")).is_file():
                self._send(200, (WEB / u.path.lstrip("/")).read_bytes(), "font/woff2", cache=True)
            elif u.path == "/app.css":
                self._send(200, (WEB / "app.css").read_bytes(), "text/css; charset=utf-8")
            elif u.path == "/vendor/pdf-lib.min.js":
                self._send(200, (WEB / "vendor" / "pdf-lib.min.js").read_bytes(), "text/javascript; charset=utf-8", cache=True)
            elif u.path == "/plantillas/team-list.pdf":
                self._send(200, (WEB / "plantillas" / "team-list.pdf").read_bytes(), "application/pdf")
            elif u.path in ("/especies.json", "/iconos.json"):   # nombres de especies y su icono de menú (hoja de Showdown)
                self._send(200, (WEB / u.path[1:]).read_bytes(), "application/json", cache=True)
            elif u.path == "/manifest.webmanifest":      # RooBot instalable como app (Chrome en Android)
                self._send(200, (WEB / "manifest.webmanifest").read_bytes(), "application/manifest+json")
            elif u.path == "/sw.js":
                self._send(200, (WEB / "sw.js").read_bytes(), "text/javascript; charset=utf-8")
            elif u.path == "/favicon.ico":
                self._send(200, (WEB / "img" / "roobot.ico").read_bytes(), "image/x-icon", cache=True)
            elif u.path.startswith(("/img/tipos/", "/img/medallas/")):   # iconos de tipo y medallas (tuyos, no van en git)
                sub = "tipos" if u.path.startswith("/img/tipos/") else "medallas"
                f = (WEB / "img" / sub / Path(u.path).name).resolve()
                if f.parent == (WEB / "img" / sub).resolve() and f.is_file() and f.suffix.lower() == ".png":
                    self._send(200, f.read_bytes(), "image/png", cache=True)
                else:
                    self._send(404, b"no encontrado", "text/plain")
            elif u.path.startswith("/img/"):
                f = (WEB / "img" / Path(u.path[5:]).name).resolve()
                types = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon",
                         ".svg": "image/svg+xml"}
                if f.parent == (WEB / "img").resolve() and f.is_file() and f.suffix.lower() in types:
                    self._send(200, f.read_bytes(), types[f.suffix.lower()])
                else:
                    self._send(404, b"no encontrado", "text/plain")
            elif u.path.startswith("/sprites/"):
                got = sprites.get(u.path[len("/sprites/"):])
                if got:
                    self._send(200, got[0], got[1], cache=True)
                else:
                    self._send(404, b"no encontrado", "text/plain")
            elif u.path == "/api/version":
                self._json({"version": APP_VERSION})
            elif u.path == "/api/mant":
                self._json(app.mant.lista())
            elif u.path == "/api/meta_especies":
                meta = app._sets_meta()
                self._json({"especies": sorted(({"base": b, "pct": m["pct"]} for b, m in meta.items()), key=lambda x: -x["pct"])})
            elif u.path in ("/api/ficha/amenaza", "/api/team/texto", "/api/equipos_meta"):
                q = parse_qs(u.query)
                try:
                    if u.path == "/api/ficha/amenaza":
                        self._json(app.amenaza_de(q.get("team", [""])[0], q.get("especie", [""])[0]))
                    elif u.path == "/api/team/texto":
                        self._json(app.team_texto(q.get("path", [""])[0]))
                    else:
                        self._json(app.equipos_meta())
                except ValueError as e:
                    self._json({"error": str(e)}, 400)
            elif u.path == "/api/portadas":
                self._json(app.portadas())
            elif u.path == "/api/jugadores":
                self._json(app.jugadores())
            elif u.path == "/api/teams":
                self._json({"teams": app.team_files()})
            elif u.path == "/api/team":
                try:
                    self._json(app.team_info(parse_qs(u.query).get("path", [""])[0]))
                except Exception as e:
                    self._json({"error": str(e)}, 400)
            elif u.path == "/api/history":
                self._json(app.history())
            elif u.path == "/api/progress":
                self._json(app.progress())
            elif u.path == "/api/teamsheet":
                try:
                    self._json(app.team_sheet(parse_qs(u.query).get("path", [""])[0]))
                except ValueError as e:
                    self._json({"error": str(e)}, 400)
            elif u.path == "/api/ajustes":
                self._json(app.ajustes())
            elif u.path == "/api/dudas":
                self._json(app.dudas_estado())
            elif u.path == "/api/logros":
                self._json(logros.estado(app))
            elif u.path == "/api/semana":
                self._json(logros.resumen_semana(app))
            elif u.path == "/api/fondos":
                self._json({"fondos": [{"id": k, "nombre": v} for k, v in sprites.FONDOS.items()]})
            elif u.path == "/api/mis_partidas":
                try:
                    self._json(app.mis_partidas(parse_qs(u.query).get("refrescar", [""])[0] == "1"))
                except ValueError as e:
                    self._json({"error": str(e)}, 400)
            elif u.path == "/api/mis_partidas/progress":
                self._json(app.lote_progress(parse_qs(u.query).get("id", [""])[0]))
            elif u.path == "/api/rivales_con":
                self._json(app.rivales_con(parse_qs(u.query).get("especie", [""])[0]))
            elif u.path == "/api/ficha/progress":
                self._json(app.ficha_progress(parse_qs(u.query).get("id", [""])[0]))
            elif u.path == "/api/weak":
                w = app.debil.stats()
                w["consejo"] = consejos.del_dia(w.get("peor"))
                self._json(w)
            elif u.path == "/api/offline":
                self._json(app.offline_estado())
            elif u.path == "/api/consulta/velocidades":
                self._json(app.consulta_velocidades(parse_qs(u.query).get("team", [""])[0]))
            elif u.path == "/api/consulta/lista":
                self._json(app.consulta_lista(parse_qs(u.query).get("team", [""])[0]))
            elif u.path == "/api/replay/progress":
                self._json(app.replay_progress(parse_qs(u.query).get("id", [""])[0]))
            elif u.path == "/api/preview_progress":
                self._json(app.preview_progress(parse_qs(u.query).get("id", [""])[0]))
            else:
                self._send(404, b"no encontrado", "text/plain")

        def do_POST(self):
            u = urlparse(self.path)
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n) or b"{}")
                if u.path == "/api/shutdown":
                    self._json({"ok": True})
                    threading.Thread(target=self.server.shutdown, daemon=True).start()
                    return
                if u.path in ("/api/mant/empezar", "/api/mant/parar"):
                    try:
                        self._json(app.mant.empezar(str(body.get("id", ""))) if u.path.endswith("empezar") else app.mant.parar())
                    except ValueError as e:
                        self._json({"error": str(e)}, 400)
                    return
                if u.path == "/api/team/add_meta":
                    try:
                        self._json(app.add_team_meta(body.get("path", "")))
                    except ValueError as e:
                        self._json({"error": str(e)}, 400)
                    return
                if u.path == "/api/team/delete":
                    try:
                        self._json(app.delete_team(body.get("path", "")))
                    except ValueError as e:
                        self._json({"error": str(e)}, 400)
                    return
                if u.path == "/api/jugadores":
                    self._json(app.jugadores_guardar(body))
                    return
                if u.path == "/api/team/add":
                    try:
                        self._json(app.add_team(body.get("source", ""), body.get("nombre", "")))
                    except ValueError as e:
                        self._json({"error": str(e)}, 400)
                    return
                if u.path in ("/api/sp/proponer", "/api/sp/aplicar"):     # v74: ajustar SP al meta
                    try:
                        if u.path == "/api/sp/proponer":
                            self._json(app.proponer_sp(body.get("path", ""), body.get("source", ""), bool(body.get("naturaleza"))))
                        else:
                            self._json(app.aplicar_sp(body.get("texto", ""), body.get("cambios") or [], body.get("path", "")))
                    except ValueError as e:
                        self._json({"error": str(e)}, 400)
                    return
                if u.path == "/api/new":
                    self._json(app.new_position(body["team"], body.get("rival") or "", body.get("kind", "mixto"),
                                                bool(body.get("realistic"))))
                elif u.path == "/api/ajustes":
                    self._json(app.set_ajustes(body))
                elif u.path == "/api/quieto":
                    self._json(app.quieto(bool(body.get("on"))))
                elif u.path == "/api/preparar":
                    self._json(app.preparar(body.get("team", ""), list(body.get("kinds") or ["mixto"]), body.get("rival") or ""))
                elif u.path == "/api/mis_partidas/enlaces":
                    self._json(app.analizar_enlaces(body.get("team", ""), body.get("texto", "")))
                elif u.path == "/api/mis_partidas/analizar":
                    self._json(app.analizar_mis_partidas(body.get("team", ""), body.get("ids"), bool(body.get("informe"))))
                elif u.path == "/api/offline/preparar":
                    self._json(app.offline_preparar())
                elif u.path == "/api/consulta/calc":
                    self._json(app.consulta_calc(body))
                elif u.path == "/api/ficha/start":
                    self._json(app.ficha_start(body.get("team", ""), bool(body.get("refresh")), bool(body.get("solo_cache"))))
                elif u.path == "/api/ficha/notes":
                    self._json(app.ficha_notes(body.get("key", ""), body.get("notes", "")))
                elif u.path == "/api/session/save":
                    self._json(app.session_save(body))
                elif u.path == "/api/replay/start":
                    self._json(app.replay_start(body.get("source", ""), body.get("team", ""), body.get("side", "")))
                elif u.path == "/api/replay/turn":
                    self._json(app.replay_turn(body["id"], int(body["idx"])))
                elif u.path == "/api/replay/practice":
                    self._json(app.replay_practice(body["id"], int(body["idx"])))
                elif u.path == "/api/revision/next":
                    self._json(app.revision_next())
                elif u.path == "/api/revision/answer":
                    self._json(app.revision_answer(body["id"], body.get("veredicto", ""), body.get("nota", "")))
                elif u.path == "/api/quiz/next":
                    with app._primer_plano():
                        self._json(app.quiz_next(body["team"], body.get("rival") or "", body.get("kind") or "mix"))
                elif u.path == "/api/quiz/answer":
                    self._json(app.quiz_answer(body["id"], body.get("choice", ""), body.get("ms", 0), bool(body.get("timeout"))))
                elif u.path == "/api/review_next":
                    self._json(app.review_next())
                elif u.path == "/api/preview_new":
                    with app._primer_plano():
                        self._json(app.preview_new(body["team"], body.get("rival") or "", bool(body.get("realistic"))))
                elif u.path == "/api/preview_bo3":
                    self._json(app.preview_bo3(body.get("id", "")))
                elif u.path == "/api/preview_hint":
                    self._json(app.preview_hint(body.get("id", ""), [int(x) for x in body.get("sel") or []]))
                elif u.path == "/api/preview_eval":
                    self._json(app.preview_eval(body["id"], [int(x) for x in body["pair"]]))
                elif u.path == "/api/duda_tp":
                    self._json(app.duda_tp(body["id"], body.get("nota") or ""))
                elif u.path == "/api/duda":
                    self._json(app.duda_guardar(body["id"], body.get("nota") or ""))
                elif u.path == "/api/dudas/next":
                    self._json(app.duda_siguiente(body.get("id") or ""))
                elif u.path == "/api/dudas/answer":
                    self._json(app.duda_juzgar(body["id"], body.get("juicio", ""), body.get("nota") or "", body.get("pid") or ""))
                elif u.path == "/api/evaluate":
                    self._json(app.evaluate(body["id"], body["choice"], body.get("label", ""), bool(body.get("otraVez"))))
                else:
                    self._json({"error": "ruta desconocida"}, 404)
            except Exception as e:
                self._json({"error": str(e).splitlines()[0][:300]}, 400)
    return H


class Server(ThreadingHTTPServer):
    # en Windows, SO_REUSEADDR deja que DOS programas escuchen en el mismo puerto (y contestaría
    # el antiguo): allí se pide el puerto en exclusiva
    allow_reuse_address = os.name != "nt"
    daemon_threads = True

    def server_bind(self):
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def _bind(handler, port: int):
    try:
        return Server(("127.0.0.1", port), handler), port
    except OSError:
        pass
    # ¿hay otra RooBot abierta en ese puerto? Se le pide que se cierre
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/api/shutdown", data=b"{}", method="POST")
        urllib.request.urlopen(req, timeout=3)
        time.sleep(2)
        return Server(("127.0.0.1", port), handler), port
    except Exception:
        pass
    for p in range(port + 1, port + 20):
        try:
            srv = Server(("127.0.0.1", p), handler)
            print(f"AVISO: el puerto {port} está ocupado (seguramente una ventana antigua de app.bat). "
                  f"Uso el {p}. Cierra la ventana antigua cuando puedas.")
            return srv, p
        except OSError:
            continue
    raise SystemExit("No encuentro un puerto libre. Cierra las ventanas antiguas de app.bat.")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Ejercicios de posición con interfaz gráfica")
    ap.add_argument("--puerto", type=int, default=8765)
    ap.add_argument("--workers", type=int, default=0, help="procesos del motor (0 = automático: núcleos − 1, hasta 6)")
    ap.add_argument("--rivales", nargs="+", default=[REG.equipos])
    ap.add_argument("--no-abrir", action="store_true")
    a = ap.parse_args(argv)
    app = App(a.workers, a.rivales, ROOT / "logs")
    srv, port = _bind(make_handler(app), a.puerto)
    url = f"http://127.0.0.1:{port}"
    print(f"RooBot · Ejercicios (versión {APP_VERSION}) en {url}  (Ctrl+C para salir)")
    if not a.no_abrir:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        app.pool.close()


if __name__ == "__main__":
    main()
