"""Prueba de humo de la interfaz en un navegador de verdad: abre cada pantalla y falla si hay errores de JavaScript.
Tarda unos minutos y necesita Playwright y Chrome, así que sólo se ejecuta si lo pides:
    set RB_UI=1 && python -m pytest tests/test_ui_humo.py        (Windows)
    RB_UI=1 python -m pytest tests/test_ui_humo.py                (Linux)"""
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

if not os.environ.get("RB_UI"):
    pytest.skip("prueba de interfaz: actívala con RB_UI=1", allow_module_level=True)
pw = pytest.importorskip("playwright.sync_api")

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def servidor():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    proc = subprocess.Popen([sys.executable, "-m", "vgclab.app", "--puerto", str(port), "--workers", "2", "--no-abrir"],
                            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{port}/"
    for _ in range(120):
        try:
            urllib.request.urlopen(url + "api/version", timeout=2)
            break
        except Exception:
            time.sleep(0.5)
    yield url
    proc.terminate()


@pytest.mark.parametrize("ancho,alto", [(1897, 898), (1100, 800)])
def test_pantallas_sin_errores(servidor, ancho, alto):
    errores = []
    with pw.sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get("RB_UI_CANAL") or None)
        pg = b.new_page(viewport={"width": ancho, "height": alto})
        pg.on("pageerror", lambda e: errores.append(str(e)))
        libre = "document.querySelector('#overlay').classList.contains('hide')"
        pg.goto(servidor)
        pg.wait_for_selector(".hero", timeout=30000)
        # «Práctica libre» de la portada: posiciones y team preview
        pg.evaluate("document.querySelector('.libre').open = true")
        pg.click('.libre [data-go="posiciones"]')
        pg.wait_for_function("document.querySelector('#controls .slot') && " + libre, timeout=180000)
        pg.evaluate("for (const s of [0,1]) if (!PICK[s]) PICK[s] = POS.view.options[s][0]; drawControls()")
        pg.keyboard.press("Enter")
        pg.wait_for_function("document.querySelector('#result .vbadge')", timeout=180000)
        pg.evaluate("goNav('preview')")
        pg.wait_for_function("document.querySelector('#tp').classList.contains('on') && " + libre, timeout=180000)
        # el menú de 4 entradas, «Estado de la app» y la práctica libre restante
        for k in ("progreso", "replay", "plan", "inicio"):
            pg.evaluate(f"document.querySelector('#rail .nav[data-kind=\"{k}\"]').click()")
            pg.wait_for_timeout(2500)
        for k in ("estado", "repaso", "quiz", "inicio"):
            pg.evaluate(f"goNav('{k}')")
            pg.wait_for_timeout(2500)
        b.close()
    assert not errores, errores
