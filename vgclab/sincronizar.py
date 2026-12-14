"""Sincronizar el progreso entre dos RooBot (el PC y la AYN Thor) por la wifi de casa.

Cómo funciona:
- Uno de los dos (normalmente el PC) «recibe»: abre un puerto en la red de casa (8766) que sólo atiende la
  sincronización y sólo si se le da el código de emparejamiento (6 cifras, en Ajustes del PC).
- El otro (la Thor) «envía»: manda todo su progreso; el que recibe lo junta con el suyo y le devuelve el resultado.
  Así los dos acaban con lo mismo. No hace falta internet ni cuentas.
- Para encontrar el PC sin escribir su IP, la Thor pregunta por difusión UDP (puerto 8767) y el PC contesta.

Qué se junta (todo lo de logs/ que es progreso, y tus equipos de teams/):
- los .csv (ejercicios, velocidades, sesiones, partidas, revisiones, categorías): todas las filas de los dos, sin repetir;
- el rating: todos los ejercicios de los dos, y se vuelve a calcular en orden de fecha (como si los hubieras hecho
  en un solo sitio);
- los errores para repasar y las preguntas de velocidades: por su id, el que más repasos lleva; los dominados en un
  sitio (se borran) también se borran en el otro;
- partidas analizadas, resúmenes, equipos rivales, partidas privadas, medallas y notas de las fichas.
No se toca ajustes.json (cada uno tiene los suyos: sprites, letra, fondo…)."""
from __future__ import annotations

import csv
import io
import json
import os
import random
import socket
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

PUERTO = 8766
PUERTO_UDP = 8767
CSVS = ("ejercicios.csv", "velocidades.csv", "sesiones.csv", "partidas.csv", "revision.csv", "categorias.csv")
VERSION = 1

# v61: las imágenes (no van en git) se pueden copiar del PC a la Thor para usarla sin internet
import re as _re
IMG_CARPETAS = ("sprites", "img/tipos", "img/medallas")
_IMG_RE = _re.compile(r"^(sprites/[a-z0-9-]+|img/tipos|img/medallas)/[A-Za-z0-9_.-]+\.(png|gif|jpg|webp)$")


def lista_imagenes_locales(web: Path) -> List[Dict[str, Any]]:
    out = []
    for c in IMG_CARPETAS:
        base = web / c
        if not base.is_dir():
            continue
        for f in base.rglob("*"):
            if f.is_file():
                rel = f.relative_to(web).as_posix()
                if _IMG_RE.match(rel):
                    out.append({"p": rel, "n": f.stat().st_size})
    return out


def imagen_valida(rel: str) -> bool:
    return bool(_IMG_RE.match(rel or "")) and ".." not in rel


# ---------------------------------------------------------------- identidad y borrados
def _conf(logs: Path) -> Dict[str, Any]:
    f = logs / "sync.json"
    try:
        c = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        c = {}
    cambio = False
    if not c.get("id"):
        c["id"], cambio = uuid.uuid4().hex[:12], True
    if not c.get("codigo"):
        c["codigo"], cambio = f"{random.SystemRandom().randint(0, 999999):06d}", True
    if not c.get("nombre"):
        c["nombre"], cambio = (socket.gethostname() or "RooBot")[:40], True
    if cambio:
        logs.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")
    return c


def conf(logs: Path) -> Dict[str, Any]:
    return _conf(logs)


def guardar_conf(logs: Path, cambios: Dict[str, Any]) -> Dict[str, Any]:
    c = _conf(logs)
    c.update(cambios)
    (logs / "sync.json").write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")
    return c


def mi_id(logs: Path) -> str:
    return _conf(logs)["id"]


def borrado(logs: Path, tipo: str, clave: Any) -> None:
    """Apunta que algo se borró aquí (un error dominado…) para que al sincronizar también se borre en el otro."""
    if clave is None:
        return
    f = logs / "sync_borrados.json"
    try:
        b = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        b = {}
    L = b.setdefault(tipo, [])
    if clave not in L:
        L.append(clave)
        b[tipo] = L[-5000:]
        f.write_text(json.dumps(b, ensure_ascii=False), encoding="utf-8")


def no_borrado(logs: Path, tipo: str, clave: Any) -> None:
    """Lo contrario: algo que se había borrado vuelve (un equipo que añades otra vez con el mismo nombre)."""
    f = logs / "sync_borrados.json"
    try:
        b = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        return
    if clave in b.get(tipo, []):
        b[tipo] = [x for x in b[tipo] if x != clave]
        f.write_text(json.dumps(b, ensure_ascii=False), encoding="utf-8")


# ---------------------------------------------------------------- recoger y aplicar
def _leer(f: Path) -> Optional[str]:
    try:
        return f.read_text(encoding="utf-8")
    except Exception:
        return None


def recoger(logs: Path, teams: Optional[Path] = None) -> Dict[str, Any]:
    d: Dict[str, Any] = {"version": VERSION, "id": mi_id(logs), "csv": {}, "json": {}, "fichas": {}, "teams": {}}
    for n in CSVS:
        t = _leer(logs / n)
        if t is not None:
            d["csv"][n] = t
    for n in ("rating.json", "repaso.json", "velocidades_repaso.json", "partidas_analizadas.json", "partidas_resumen.json",
              "partidas_info.json", "partidas_privadas.json", "logros.json", "repaso_contador.json", "sync_borrados.json",
              "tp_historial.json", "dudas.json", "dudas_tp.json", "jugadores.json"):
        t = _leer(logs / n)
        if t is not None:
            try:
                d["json"][n] = json.loads(t)
            except Exception:
                pass
    fd = logs / "fichas"
    if fd.is_dir():
        for f in fd.glob("*.json"):
            t = _leer(f)
            if t is not None:
                d["fichas"][f.name] = {"t": f.stat().st_mtime, "c": t}
    if teams and teams.is_dir():
        for f in teams.glob("*.txt"):                     # sólo tus equipos (los de la raíz de teams/)
            t = _leer(f)
            if t is not None:
                d["teams"][f.name] = {"t": f.stat().st_mtime, "c": t}
    return d


def _escribir(f: Path, texto: str) -> None:
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".sync.tmp")
    tmp.write_text(texto, encoding="utf-8")
    tmp.replace(f)


def aplicar(logs: Path, teams: Optional[Path], d: Dict[str, Any]) -> None:
    for n, t in d.get("csv", {}).items():
        if n in CSVS:
            _escribir(logs / n, t)
    for n, v in d.get("json", {}).items():
        if n.endswith(".json") and "/" not in n and "\\" not in n:
            _escribir(logs / n, json.dumps(v, ensure_ascii=False))
    for n, x in d.get("fichas", {}).items():
        if n.endswith(".json") and "/" not in n and "\\" not in n:
            f = logs / "fichas" / n
            if not f.exists() or f.stat().st_mtime < x["t"] - 1:
                _escribir(f, x["c"])
                os.utime(f, (x["t"], x["t"]))
    if teams:
        # v71: los equipos que quitaste en el otro (o aquí) se apartan a _a_borrar/equipos (nada se borra)
        quitados = set(((d.get("json") or {}).get("sync_borrados.json") or {}).get("equipos") or [])
        for n in quitados:
            f = teams / n
            if n.endswith(".txt") and "/" not in n and "\\" not in n and f.exists():
                dest = teams.parent / "_a_borrar" / "equipos"
                dest.mkdir(parents=True, exist_ok=True)
                f.replace(dest / (time.strftime("%Y%m%d-%H%M%S_") + n))
        for n, x in d.get("teams", {}).items():
            if n in quitados:
                continue
            if n.endswith(".txt") and "/" not in n and "\\" not in n:
                f = teams / n
                if not f.exists() or f.stat().st_mtime < x["t"] - 1:
                    _escribir(f, x["c"])
                    os.utime(f, (x["t"], x["t"]))


# ---------------------------------------------------------------- juntar
def _csv_juntar(a: Optional[str], b: Optional[str]) -> str:
    filas: List[List[str]] = []
    cab: Optional[List[str]] = None
    vistos = set()
    for t in (a, b):
        if not t:
            continue
        r = list(csv.reader(io.StringIO(t)))
        if not r:
            continue
        if cab is None:
            cab = r[0]
        for fila in r[1:]:
            k = "\x1f".join(fila)
            if fila and k not in vistos:
                vistos.add(k)
                filas.append(fila)
    if cab is None:
        return ""
    if cab and cab[0] == "fecha":
        filas.sort(key=lambda f: f[0] if f else "")     # orden estable: dentro del mismo minuto, como venían
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\r\n")
    w.writerow(cab)
    w.writerows(filas)
    return out.getvalue()


def rating_juntar(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
    """Todos los ejercicios de los dos y el rating recalculado en orden de fecha (misma fórmula que Rating.update)."""
    out: Dict[str, Any] = {}
    for area in set(a) | set(b):
        # cada ejercicio se reconoce por (fecha, dificultad, puntos, cuántos iguales van antes): así, al sincronizar
        # otra vez (con el rating ya recalculado) no se duplica, y dos ejercicios iguales en el mismo minuto no se pierden
        ev, vistos = [], set()
        for src in (a.get(area) or {}, b.get(area) or {}):
            cuenta: Dict[Any, int] = {}
            for h in src.get("hist", []):
                if len(h) < 4:
                    continue
                base = (h[0], round(float(h[2])), round(float(h[3])))
                cuenta[base] = cuenta.get(base, 0) + 1
                k = base + (cuenta[base],)
                if k not in vistos:
                    vistos.add(k)
                    ev.append(h)
        ev.sort(key=lambda h: h[0])
        r, n, hist = 1500.0, 0, []
        for h in ev:
            dif, pts = float(h[2]), float(h[3])
            esperado = 1 / (1 + 10 ** ((dif - r) / 400))
            k = 40 if n < 30 else 24
            antes = r
            r = round(r + k * (pts / 100 - esperado), 1)
            n += 1
            hist.append([h[0], r, round(dif), round(pts), antes])
        na, nb = (a.get(area) or {}).get("n", 0), (b.get(area) or {}).get("n", 0)
        out[area] = {"r": r if ev else (a.get(area) or b.get(area) or {}).get("r", 1500.0), "n": max(n, na, nb) if not ev else n,
                     "hist": hist[-2000:]}
    return out


def _por_clave(a: List[Dict[str, Any]], b: List[Dict[str, Any]], clave: Callable[[Dict[str, Any]], Any],
               mejor: Callable[[Dict[str, Any]], Any], borrados: set) -> List[Dict[str, Any]]:
    d: Dict[Any, Dict[str, Any]] = {}
    orden: List[Any] = []
    for x in list(a or []) + list(b or []):
        k = clave(x)
        if k is None or k in borrados:
            continue
        if k not in d:
            orden.append(k)
            d[k] = x
        elif mejor(x) > mejor(d[k]):
            d[k] = x
    return [d[k] for k in orden]


def juntar(a: Dict[str, Any], b: Dict[str, Any]) -> Dict[str, Any]:
    """Junta el progreso de dos dispositivos. Es simétrico: juntar(a, b) y juntar(b, a) dan lo mismo en lo importante."""
    out: Dict[str, Any] = {"version": VERSION, "csv": {}, "json": {}, "fichas": {}, "teams": {}}
    for n in set(a.get("csv", {})) | set(b.get("csv", {})):
        out["csv"][n] = _csv_juntar(a["csv"].get(n) if "csv" in a else None, b["csv"].get(n) if "csv" in b else None)
    ja, jb, jo = a.get("json", {}), b.get("json", {}), out["json"]
    bo_a, bo_b = ja.get("sync_borrados.json") or {}, jb.get("sync_borrados.json") or {}
    borr = {t: sorted(set(bo_a.get(t, [])) | set(bo_b.get(t, [])), key=str) for t in set(bo_a) | set(bo_b)}
    if borr:
        jo["sync_borrados.json"] = borr
    if "rating.json" in ja or "rating.json" in jb:
        jo["rating.json"] = rating_juntar(ja.get("rating.json") or {}, jb.get("rating.json") or {})
    if "repaso.json" in ja or "repaso.json" in jb:
        jo["repaso.json"] = _por_clave(ja.get("repaso.json") or [], jb.get("repaso.json") or [], lambda x: x.get("id"),
                                       lambda x: (x.get("repasos", 0), x.get("nivel", 0)), set(borr.get("repaso", [])))
    if "velocidades_repaso.json" in ja or "velocidades_repaso.json" in jb:
        jo["velocidades_repaso.json"] = _por_clave(ja.get("velocidades_repaso.json") or [], jb.get("velocidades_repaso.json") or [],
                                                   lambda x: (x.get("q") or {}).get("key"), lambda x: (x.get("nivel", 0), x.get("due", 0)),
                                                   set(borr.get("velocidades", [])))
    if "partidas_analizadas.json" in ja or "partidas_analizadas.json" in jb:
        jo["partidas_analizadas.json"] = list(dict.fromkeys((ja.get("partidas_analizadas.json") or []) + (jb.get("partidas_analizadas.json") or [])))
    for n in ("partidas_resumen.json", "partidas_info.json"):
        if n in ja or n in jb:
            d = dict(ja.get(n) or {})
            for k, v in (jb.get(n) or {}).items():
                if k not in d or (isinstance(v, dict) and v.get("informe") and not (d[k] or {}).get("informe")):
                    d[k] = v
            jo[n] = d
    if "partidas_privadas.json" in ja or "partidas_privadas.json" in jb:
        jo["partidas_privadas.json"] = _por_clave(ja.get("partidas_privadas.json") or [], jb.get("partidas_privadas.json") or [],
                                                  lambda x: x.get("id"), lambda x: 0, set())
    if "tp_historial.json" in ja or "tp_historial.json" in jb:
        l = _por_clave(ja.get("tp_historial.json") or [], jb.get("tp_historial.json") or [],
                       lambda x: (x.get("fecha"), x.get("rival"), tuple(x.get("sel") or [])), lambda x: 0, set())
        jo["tp_historial.json"] = sorted(l, key=lambda x: x.get("fecha") or "")[-400:]
    if "dudas.json" in ja or "dudas.json" in jb:      # v64: «Mis dudas»; si en uno ya se juzgó, gana ese
        jo["dudas.json"] = _por_clave(ja.get("dudas.json") or [], jb.get("dudas.json") or [], lambda x: x.get("id"),
                                      lambda x: (1 if x.get("juicio") else 0, x.get("juzgada") or ""), set())
    if "logros.json" in ja or "logros.json" in jb:
        d = dict(ja.get("logros.json") or {})
        for k, v in (jb.get("logros.json") or {}).items():
            d[k] = min(d[k], v) if k in d and d[k] else v
        jo["logros.json"] = d
    if "repaso_contador.json" in ja or "repaso_contador.json" in jb:
        dis: Dict[str, Dict[str, int]] = {}
        for src, ident in ((ja.get("repaso_contador.json") or {}, a.get("id", "a")), (jb.get("repaso_contador.json") or {}, b.get("id", "b"))):
            por = src.get("dispositivos") if "dispositivos" in src else ({ident: src} if src else {})
            for dev, cont in por.items():
                m = dis.setdefault(dev, {})
                for k, v in cont.items():
                    m[k] = max(m.get(k, 0), v)
        jo["repaso_contador.json"] = {"dispositivos": dis}
    if "dudas_tp.json" in ja or "dudas_tp.json" in jb:      # v71: «No me convence» del team preview
        jo["dudas_tp.json"] = _por_clave(ja.get("dudas_tp.json") or [], jb.get("dudas_tp.json") or [],
                                         lambda x: (x.get("fecha"), "|".join(x.get("sel") or [])), lambda x: len(x.get("nota") or ""), set())[-200:]
    if "jugadores.json" in ja or "jugadores.json" in jb:     # v71: perfiles de la hoja del torneo; gana el más reciente
        pa, pb = ja.get("jugadores.json") or {}, jb.get("jugadores.json") or {}
        per = {}
        fuera = set((jo.get("sync_borrados.json") or {}).get("jugadores") or [])
        for x in (pa.get("perfiles") or []) + (pb.get("perfiles") or []):
            if x.get("id") and x["id"] not in fuera and (x["id"] not in per or (x.get("t") or 0) > (per[x["id"]].get("t") or 0)):
                per[x["id"]] = x
        jo["jugadores.json"] = {"perfiles": list(per.values()), "activo": pa.get("activo") or pb.get("activo")}
    quitados = set((jo.get("sync_borrados.json") or {}).get("equipos") or [])
    for clave in ("fichas", "teams"):
        for n in set(a.get(clave, {})) | set(b.get(clave, {})):
            if clave == "teams" and n in quitados:
                continue
            xa, xb = a.get(clave, {}).get(n), b.get(clave, {}).get(n)
            out[clave][n] = xa if not xb or (xa and xa["t"] >= xb["t"]) else xb
    return out


def resumen(d: Dict[str, Any]) -> Dict[str, int]:
    """Cuánto hay (para decir qué se ha juntado)."""
    def filas(n):
        t = d.get("csv", {}).get(n) or ""
        return max(0, len(t.strip().splitlines()) - 1) if t.strip() else 0
    return {"ejercicios": filas("ejercicios.csv"), "velocidades": filas("velocidades.csv"),
            "errores": len(d.get("json", {}).get("repaso.json") or []),
            "partidas": len(d.get("json", {}).get("partidas_analizadas.json") or []),
            "equipos": len(d.get("teams", {}))}


# ---------------------------------------------------------------- el que recibe (el PC)
class Receptor:
    """Escucha en la red de casa sólo para sincronizar. `al_recibir(datos)` junta, aplica y devuelve lo juntado."""

    def __init__(self, logs: Path, al_recibir: Callable[[Dict[str, Any]], Dict[str, Any]], web: Optional[Path] = None):
        self.logs, self.al_recibir, self.web = logs, al_recibir, web
        self.srv: Optional[ThreadingHTTPServer] = None
        self.udp: Optional[socket.socket] = None
        self.ultima: Optional[Dict[str, Any]] = None
        self.error: Optional[str] = None
        self._fallos: Dict[str, List[float]] = {}

    @property
    def activo(self) -> bool:
        return self.srv is not None

    def arrancar(self) -> None:
        if self.srv:
            return
        rec = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _json(self, obj, code=200):
                b = json.dumps(obj, ensure_ascii=False).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def _codigo_ok(self) -> bool:
                ip = self.client_address[0]
                ahora = time.time()
                f = [t for t in rec._fallos.get(ip, []) if ahora - t < 300]
                rec._fallos[ip] = f
                if len(f) >= 8:                           # demasiados intentos: 5 minutos sin atender a esa IP
                    return False
                if self.headers.get("X-RooBot-Codigo", "") == _conf(rec.logs)["codigo"]:
                    return True
                f.append(ahora)
                time.sleep(1.0)
                return False

            def do_GET(self):
                if self.path == "/hola":
                    c = _conf(rec.logs)
                    self._json({"roobot": True, "nombre": c["nombre"], "version": VERSION})
                elif self.path in ("/imagenes",) or self.path.startswith("/imagen?"):
                    # v61: las imágenes del PC (sprites, tipos, medallas), sólo con el código
                    if not rec.web:
                        return self._json({"error": "no"}, 404)
                    if not self._codigo_ok():
                        return self._json({"error": "Código de emparejamiento incorrecto"}, 403)
                    if self.path == "/imagenes":
                        return self._json({"imagenes": lista_imagenes_locales(rec.web)})
                    from urllib.parse import parse_qs, urlparse
                    rel = (parse_qs(urlparse(self.path).query).get("p") or [""])[0]
                    f = rec.web / rel
                    if not imagen_valida(rel) or not f.is_file():
                        return self._json({"error": "no"}, 404)
                    b = f.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/octet-stream")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                else:
                    self._json({"error": "no"}, 404)

            def do_POST(self):
                if self.path != "/sync":
                    return self._json({"error": "no"}, 404)
                if not self._codigo_ok():
                    return self._json({"error": "Código de emparejamiento incorrecto"}, 403)
                try:
                    n = int(self.headers.get("Content-Length") or 0)
                    if n > 200 * 1024 * 1024:
                        return self._json({"error": "demasiado grande"}, 413)
                    datos = json.loads(self.rfile.read(n) or b"{}")
                    junto = rec.al_recibir(datos)
                    rec.ultima = {"t": time.time(), "desde": datos.get("nombre") or self.client_address[0], **resumen(junto)}
                    self._json({"ok": True, "datos": junto, "nombre": _conf(rec.logs)["nombre"]})
                except Exception as e:
                    self._json({"error": str(e)[:300]}, 500)

        try:
            self.srv = ThreadingHTTPServer(("0.0.0.0", PUERTO), H)
        except OSError as e:
            self.error = f"No puedo abrir el puerto {PUERTO}: {e}"
            self.srv = None
            return
        self.error = None
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        threading.Thread(target=self._responder_udp, daemon=True).start()

    def parar(self) -> None:
        if self.srv:
            try:
                self.srv.shutdown()
                self.srv.server_close()
            except Exception:
                pass
        self.srv = None
        if self.udp:
            try:
                self.udp.close()
            except Exception:
                pass
        self.udp = None

    def _responder_udp(self) -> None:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(("0.0.0.0", PUERTO_UDP))
            self.udp = s
        except OSError:
            return
        while self.srv:
            try:
                msg, de = s.recvfrom(256)
            except OSError:
                break
            if msg.strip() == b"ROOBOT?":
                try:
                    s.sendto(json.dumps({"roobot": True, "puerto": PUERTO, "nombre": _conf(self.logs)["nombre"]}).encode(), de)
                except OSError:
                    pass


# ---------------------------------------------------------------- el que envía (la Thor)
def buscar(espera: float = 1.5) -> List[Dict[str, Any]]:
    """Pregunta por la wifi qué RooBot están recibiendo. Devuelve [{ip, puerto, nombre}]."""
    out: List[Dict[str, Any]] = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.settimeout(0.3)
        s.sendto(b"ROOBOT?", ("255.255.255.255", PUERTO_UDP))
        fin = time.time() + espera
        while time.time() < fin:
            try:
                msg, de = s.recvfrom(1024)
                j = json.loads(msg)
                if j.get("roobot") and not any(x["ip"] == de[0] for x in out):
                    out.append({"ip": de[0], "puerto": j.get("puerto", PUERTO), "nombre": j.get("nombre", de[0])})
            except socket.timeout:
                continue
            except Exception:
                continue
        s.close()
    except OSError:
        pass
    return out


def _host_puerto(host: str, puerto: Optional[int]):
    if ":" in host and host.count(":") == 1:
        host, p = host.split(":")
        puerto = puerto or int(p)
    return host, puerto or PUERTO


def imagenes_del_otro(host: str, codigo: str, puerto: Optional[int] = None, timeout: float = 20) -> List[Dict[str, Any]]:
    """La lista de imágenes del PC (para copiar a la Thor las que le falten)."""
    host, puerto = _host_puerto(host, puerto)
    req = urllib.request.Request(f"http://{host}:{puerto}/imagenes", headers={"X-RooBot-Codigo": codigo})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read()).get("imagenes") or []
    except urllib.error.HTTPError as e:
        raise ValueError("Código incorrecto" if e.code == 403 else f"El PC respondió {e.code}")
    except (urllib.error.URLError, socket.timeout, OSError):
        raise ValueError(f"No encuentro RooBot en {host}")


def bajar_imagen(host: str, codigo: str, rel: str, puerto: Optional[int] = None, timeout: float = 20) -> bytes:
    from urllib.parse import quote
    host, puerto = _host_puerto(host, puerto)
    req = urllib.request.Request(f"http://{host}:{puerto}/imagen?p={quote(rel)}", headers={"X-RooBot-Codigo": codigo})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def enviar(host: str, codigo: str, datos: Dict[str, Any], puerto: Optional[int] = None, timeout: float = 60) -> Dict[str, Any]:
    if ":" in host and host.count(":") == 1:                 # «192.168.1.23:8766»
        host, p = host.split(":")
        puerto = puerto or int(p)
    puerto = puerto or PUERTO
    cuerpo = json.dumps(datos, ensure_ascii=False).encode()
    req = urllib.request.Request(f"http://{host}:{puerto}/sync", data=cuerpo, method="POST",
                                 headers={"Content-Type": "application/json", "X-RooBot-Codigo": codigo})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read())
        except Exception:
            j = {}
        raise ValueError(j.get("error") or f"El otro RooBot respondió {e.code}")
    except (urllib.error.URLError, socket.timeout, OSError):
        raise ValueError(f"No encuentro RooBot en {host}: ¿está el PC encendido, con RooBot abierto y «Recibir» activado, en la misma wifi?")
