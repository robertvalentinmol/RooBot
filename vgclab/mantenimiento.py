"""RooBot · mantenimiento desde la app (v72): lo mismo que las opciones 1 a 7 de mantenimiento.bat, con un botón cada
una en «Ajustes → Mantenimiento». Se lanza un proceso por paso (python -m vgclab.…), uno detrás de otro, y la app
enseña el paso, el tiempo y las últimas líneas. Sólo una tarea a la vez; «Parar» corta el paso y lo que cuelga de él.
Lo que escribe cada tarea queda también en logs/mantenimiento.log."""
from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Dict, Optional

from .rutas import ROOT

PY = sys.executable or "python"

# pasos: (texto, argumentos de python -m …). "IMPORTAR" se decide al empezar (hoja de la regulación o equipos_nuevos.txt)
APRENDER = ("Descargando repeticiones nuevas y actualizando el juez", ["vgclab.calibrar", "--aprender", "--replays", "500", "--rating", "1500"])
USO_RIVAL = ("Lo que suele traer cada rival al team preview", ["vgclab.uso_rival"])
REF = ("Midiendo con el juez de siempre (referencia)", ["vgclab.calibrar", "--juez", "manual"])
MEDIR = ("Midiendo la app con el juez actual", ["vgclab.calibrar"])
REVISION = ("Prueba con tu revisión de la app", ["vgclab.calibrar", "--prueba-revision"])
SPRITES = ("Sprites de los equipos (sólo los que faltan)", ["vgclab.sprites"])

TAREAS: Dict[str, Dict[str, Any]] = {
    "1": {"titulo": "Rutina mensual completa", "dura": "1–1,5 h", "internet": True, "motor": True,
          "desc": "Todo lo de abajo seguido: equipos nuevos y sus sprites, repeticiones nuevas para el juez, lo que trae "
                  "cada rival y la comprobación final. Una vez al mes.",
          "pasos": ["IMPORTAR", SPRITES, APRENDER, USO_RIVAL, REF, MEDIR, REVISION]},
    "2": {"titulo": "Importar equipos nuevos y sus sprites", "dura": "5–10 min", "internet": True, "motor": False,
          "desc": "Baja de la hoja de VGCPastes los equipos de la regulación que aún no tienes (y los de equipos_nuevos.txt), "
                  "los adapta a Champions y baja los sprites que falten. Lo único que hace falta cuando salen equipos.",
          "pasos": ["IMPORTAR", SPRITES]},
    "3": {"titulo": "Actualizar el juez con repeticiones nuevas", "dura": "15–25 min", "internet": True, "motor": True,
          "desc": "Baja hasta 500 repeticiones nuevas de 1500+ y vuelve a enseñar al juez (cómo de buena es cada posición). "
                  "Después recalcula lo que suele traer cada rival al team preview.",
          "pasos": [APRENDER, USO_RIVAL]},
    "4": {"titulo": "Comprobar el juez frente al de siempre", "dura": "25–35 min", "internet": False, "motor": True,
          "desc": "Enseña al juez con las repeticiones guardadas y mide la app con el juez de siempre y con el aprendido, "
                  "más la prueba con tu revisión. Sirve para ver si el juez nuevo acierta más.",
          "pasos": [("Enseñando al juez con las repeticiones guardadas", ["vgclab.calibrar", "--aprender", "--solo-guardadas"]),
                    REF, MEDIR, REVISION]},
    "5": {"titulo": "Medir la app (calibración rápida)", "dura": "~12 min", "internet": False, "motor": False,
          "desc": "Pasa la app por el banco de partidas y dice cuántas jugadas de buenos jugadores da por buenas. "
                  "No cambia nada: sólo mide. El resultado sale en «Estado de la app».",
          "pasos": [MEDIR]},
    "6": {"titulo": "Experimentos", "dura": "3–4 h", "internet": False, "motor": False,
          "desc": "Prueba variantes del análisis (más simulaciones, otros pesos…) contra el banco y guarda cuál acierta más. "
                  "No cambia la app por su cuenta. Mejor de noche.",
          "pasos": [("Experimentos", ["vgclab.experimentos"])]},
    "7": {"titulo": "Experiencia", "dura": "1–1,5 h", "internet": False, "motor": True,
          "desc": "Aprende de las repeticiones guardadas qué suelen hacer los jugadores en cada situación (la «experiencia» "
                  "que usa «lo más probable que haga el rival»).",
          "pasos": [("Experiencia", ["vgclab.experiencia"])]},
}


class Mantenimiento:
    def __init__(self, logs: Path, al_acabar=None):
        self.logs = logs
        self.al_acabar = al_acabar            # (id) → lo que tenga que refrescar la app (nombres de equipos…)
        self.lock = threading.Lock()
        self.proc: Optional[subprocess.Popen] = None
        self.est: Dict[str, Any] = {"tarea": None}
        self.lineas: deque = deque(maxlen=200)
        self.parar_ya = False

    # ---------------------------------------------------------------- lo que ve la app
    def lista(self) -> Dict[str, Any]:
        return {"tareas": [{"id": k, **{c: v for c, v in t.items() if c != "pasos"}, "nPasos": len(t["pasos"])}
                           for k, t in TAREAS.items()],
                "estado": self.estado()}

    def estado(self) -> Dict[str, Any]:
        e = dict(self.est)
        if e.get("tarea"):
            e["segundos"] = round((e.get("fin") or time.time()) - e["inicio"])
            e["lineas"] = list(self.lineas)[-14:]
        return e

    # ---------------------------------------------------------------- empezar y parar
    def empezar(self, tid: str) -> Dict[str, Any]:
        if tid not in TAREAS:
            raise ValueError("No conozco esa tarea")
        with self.lock:
            if self.est.get("tarea") and self.est.get("corriendo"):
                raise ValueError(f"Ya hay una tarea en marcha: {TAREAS[self.est['tarea']]['titulo']}")
            pasos = [self._importar() if p == "IMPORTAR" else p for p in TAREAS[tid]["pasos"]]
            self.lineas.clear()
            self.parar_ya = False
            self.est = {"tarea": tid, "titulo": TAREAS[tid]["titulo"], "corriendo": True, "inicio": time.time(),
                        "paso": 0, "nPasos": len(pasos), "textoPaso": pasos[0][0], "resultado": None,
                        "motor": TAREAS[tid]["motor"]}
        threading.Thread(target=self._correr, args=(tid, pasos), daemon=True).start()
        return self.estado()

    def parar(self) -> Dict[str, Any]:
        self.parar_ya = True
        p = self.proc
        if p and p.poll() is None:
            self._matar(p)
        return self.estado()

    @staticmethod
    def _matar(p: subprocess.Popen) -> None:
        """Corta el paso y lo que cuelga de él (los motores de node que lanza la calibración)."""
        try:
            if os.name == "nt":
                subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, timeout=20)
            else:
                import signal
                os.killpg(os.getpgid(p.pid), signal.SIGTERM)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass

    def _importar(self):
        """Como :hacer_importar de mantenimiento.bat: de la hoja de la regulación (y equipos_nuevos.txt) o, sin hoja,
        sólo de equipos_nuevos.txt."""
        nuevos = ROOT / "equipos_nuevos.txt"
        try:
            hoja = subprocess.run([PY, "-m", "vgclab.regulacion", "--tiene-hoja"], cwd=ROOT, capture_output=True,
                                  timeout=60).returncode == 0
        except Exception:
            hoja = False
        if hoja:
            return ("Equipos nuevos de la hoja de la regulación",
                    ["vgclab.importar", "--hoja"] + (["equipos_nuevos.txt"] if nuevos.exists() else []))
        if nuevos.exists():
            return ("Equipos de equipos_nuevos.txt", ["vgclab.importar", "equipos_nuevos.txt"])
        raise ValueError("Esta regulación no tiene hoja de equipos y no hay equipos_nuevos.txt: añade tus equipos en "
                         "«Mi equipo → Añadir equipo» o crea equipos_nuevos.txt en la carpeta de RooBot.")

    def _correr(self, tid: str, pasos) -> None:
        env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
        log = self.logs / "mantenimiento.log"
        resultado = "hecho"
        try:
            with open(log, "a", encoding="utf-8") as fl:
                fl.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M')} · {TAREAS[tid]['titulo']} =====\n")
                for n, (texto, args) in enumerate(pasos):
                    if self.parar_ya:
                        resultado = "parada"
                        break
                    self.est.update(paso=n, textoPaso=texto)
                    self.lineas.append(f"[{n + 1}/{len(pasos)}] {texto}…")
                    fl.write(f"[{n + 1}/{len(pasos)}] {texto}\n")
                    kw: Dict[str, Any] = {}
                    if os.name == "nt":
                        kw["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, "CREATE_NO_WINDOW", 0)
                    else:
                        kw["start_new_session"] = True
                    self.proc = subprocess.Popen([PY, "-m"] + args, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                                                 stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True,
                                                 encoding="utf-8", errors="replace", bufsize=1, **kw)
                    for linea in self.proc.stdout:
                        linea = linea.rstrip()
                        if linea:
                            self.lineas.append(linea[:300])
                            fl.write(linea + "\n")
                    code = self.proc.wait()
                    if self.parar_ya:
                        resultado = "parada"
                        break
                    if code != 0:
                        resultado = "error"
                        # lo que dice el error, en una línea (la última «…Error: mensaje» del paso)
                        msg = next((l.split(": ", 1)[1] for l in reversed(self.lineas) if "Error: " in l and ": " in l), "")
                        if "urlopen" in msg or "descargar" in msg.lower() or "conexi" in msg.lower():
                            msg = "No pude descargar lo que hacía falta: ¿hay internet? (el detalle, abajo)"
                        self.est["mensaje"] = (f"El paso «{texto}» falló. " + msg[:240]).strip()
                        self.lineas.append(f"El paso «{texto}» terminó con un error (código {code}).")
                        break
        except Exception as e:
            resultado = "error"
            self.lineas.append(f"Error: {e}")
        finally:
            self.proc = None
            self.est.update(corriendo=False, resultado=resultado, fin=time.time())
            if self.al_acabar:
                try:
                    self.al_acabar(tid)
                except Exception:
                    pass
