# Veredicto por riesgo en las posiciones — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la jugada recomendada sea la más segura entre las que no pierden mucho valor, y que la corrección castigue sólo el riesgo que sobra (Correcta / Correcta, pero arriesgada / Fallo por riesgo), explicando el peor caso.

**Architecture:** el cálculo de riesgo es una función pura en `vgclab/veredicto.py` sobre la tabla que la búsqueda ya produce (tus K jugadas × K respuestas plausibles del rival). `App._valorar` la aplica después del veredicto por valor; `App._evaluate` presenta la jugada segura como recomendada y describe el peor caso con el comando `outcome` del motor. La interfaz añade un bloque «Peor caso». El motor (Node) no cambia.

**Tech Stack:** Python 3 (servidor), JavaScript sin frameworks (interfaz), motor Node + Pokémon Showdown, pytest, Playwright para las capturas.

**Spec:** `docs/superpowers/specs/2026-12-11-riesgo-design.md` (sección «Diseño (posiciones)»). El team preview va en un plan aparte.

## Global Constraints

- Escala de valor −1…+1; 0,10 = 5 puntos de opciones de ganar.
- Cerca (no pierde mucho valor): `q[mejor] − q[i] < 0,20` (= `LOSS_ERROR`).
- Segura: entre las cercanas, mayor `peor[i] = min_j M[i][j]`; a igualdad, mayor `q[i]`.
- Riesgo = `peor[segura] − peor[tuya]`. Franjas: `< 0,10` Correcta · `0,10–0,30` Correcta, pero arriesgada · `≥ 0,30` Fallo por riesgo.
- «Correcta, pero arriesgada» no baja el rating. Los errores por valor y la comprobación a dos turnos («Dudosa») siguen como ahora.
- Textos de la interfaz en español; todo cabe sin scroll en PC 1920×960, portátil 1366×658 y Thor 853×480.
- Nada se borra (se mueve a `_a_borrar`); **no se hace commit sin preguntar al usuario** (sustituye a los pasos de commit).
- Variable `ROOBOT_SIN_RIESGO=1` desactiva el veredicto por riesgo (para comparar versiones).

## Review Focus

- Finales (resolutor hasta el final): la tabla es `exp_res["matrix"]` con sus `q_exp`; el riesgo debe calcularse sobre ésa, no sobre la de un turno → test en Task 2.
- Sólo una jugada válida o todas las respuestas iguales: riesgo 0 y Correcta, sin dividir entre cero ni elegir fila inválida (`bad_rows`) → test en Task 1.
- Tu jugada con error por valor (o «Discutible»/«Dudosa»): el riesgo no cambia ese veredicto → test en Task 1.
- `outcome` falla en modo realista (respuesta pensada para un mundo posible): la explicación se queda sin «quién cae», sin romper el resultado → test en Task 2.
- «Otra vez», «Mis dudas» (fondo) y «Analizar partida» usan `_valorar`: deben mostrar el mismo riesgo sin tocar el rating → comprobación en Task 3.

---

### Task 1: Cálculo y franjas del riesgo (función pura)

**Files:**
- Modify: `vgclab/veredicto.py` (constantes y dos funciones nuevas al final del bloque de veredictos)
- Test: `tests/test_veredicto_riesgo.py` (nuevo)

**Interfaces:**
- Produces: `RIESGO_AVISO = 0.10`, `RIESGO_FALLO = 0.30`, `ARRIESGADA = "Correcta, pero arriesgada: hay una jugada casi igual de buena con menos riesgo"`, `FALLO_RIESGO = "Fallo por riesgo: arriesgas mucho más que con una jugada casi igual de buena"`.
- Produces: `riesgo_tabla(M: List[List[float]], q: Sequence[float], valid: Sequence[int], mine: int) -> Dict` con claves `segura: int`, `peor: Dict[int, int]` (fila → columna de su peor caso), `peor_valor: Dict[int, float]`, `riesgo: float` (≥ 0), `cerca: List[int]`.
- Produces: `veredicto_riesgo(tone_valor: str, prudente: bool, riesgo: float, pts: int) -> Optional[Tuple[str, str, int, str]]` → `(texto, tono, puntos, franja)` con franja `"segura" | "arriesgada" | "fallo"`; `None` si no aplica (tono de valor `bad`, prudente, o `ROOBOT_SIN_RIESGO`).

- [ ] **Step 1: Write the failing tests**

```python
from vgclab import veredicto as V

M = [[0.30, 0.25, 0.20],    # 0: la de más valor y segura a la vez
     [0.50, 0.40, -0.40],   # 1: más valor medio, peor caso malo
     [0.10, 0.10, 0.10]]    # 2: segura pero lejos en valor
col = [0.4, 0.4, 0.2]
q = [sum(M[i][j] * col[j] for j in range(3)) for i in range(3)]

def test_segura_entre_las_cercanas():
    r = V.riesgo_tabla(M, q, [0, 1, 2], mine=1)
    assert r["segura"] == 0 and 2 not in r["cerca"]          # la 2 pierde ≥ 0,20 de valor: no compite
    assert r["peor"][1] == 2 and abs(r["riesgo"] - 0.60) < 1e-9

def test_franjas():
    assert V.veredicto_riesgo("good", False, 0.05, 95)[3] == "segura"
    assert V.veredicto_riesgo("good", False, 0.15, 95)[:2] == (V.ARRIESGADA, "ok")
    t = V.veredicto_riesgo("ok", False, 0.30, 80)
    assert t[:2] == (V.FALLO_RIESGO, "bad") and t[2] <= V.puntos(0.30)

def test_no_toca_errores_ni_prudentes(monkeypatch):
    assert V.veredicto_riesgo("bad", False, 0.5, 20) is None
    assert V.veredicto_riesgo("ok", True, 0.5, 70) is None
    monkeypatch.setenv("ROOBOT_SIN_RIESGO", "1")
    assert V.veredicto_riesgo("good", False, 0.5, 95) is None

def test_casos_limite():
    r = V.riesgo_tabla([[0.2, 0.2]], [0.2], [0], mine=0)
    assert r["segura"] == 0 and r["riesgo"] == 0.0
    r = V.riesgo_tabla(M, q, [0, 2], mine=0)                  # la 1 es inválida (bad_rows): nunca es segura
    assert r["segura"] in (0, 2) and 1 not in r["peor"]
```

- [ ] **Step 2: Run** `python3 -m pytest -q tests/test_veredicto_riesgo.py` → FAIL (`AttributeError: riesgo_tabla`).
- [ ] **Step 3: Implement** las constantes y `riesgo_tabla` / `veredicto_riesgo` en `vgclab/veredicto.py`. Puntos de «Fallo por riesgo» = `min(pts, puntos(riesgo))`; de «arriesgada» = `pts` (el rating lo protege la Task 2); de «segura» = `pts`. Si `mine` no está en `valid`, `riesgo = 0`.
- [ ] **Step 4: Run** `python3 -m pytest -q tests/test_veredicto_riesgo.py` → 4 passed.

### Task 2: Aplicarlo en la corrección y describir el peor caso

**Files:**
- Modify: `vgclab/app.py` — `_valorar` (tras `V.veredicto`, ~línea 1190), `_evaluate` (presentación del resultado, ~1400–1420) y `Rating.update` (~376)
- Test: `tests/test_riesgo_app.py` (nuevo)

**Interfaces:**
- Consumes: `V.riesgo_tabla`, `V.veredicto_riesgo` (Task 1).
- Produces: en el dict de `_valorar`: `"riesgo": {"segura": int, "peor": Dict[int,int], "peor_valor": Dict[int,float], "valor": float, "franja": str} | None`.
- Produces: `Rating.update(area, difficulty, points, sin_bajar: bool = False)`: con `sin_bajar` el cambio nunca es negativo.
- Produces: en la respuesta de `/api/evaluate` (y de «Mis dudas» y «Analizar partida»): `"riesgo": {"franja": str, "valor": float, "tuya": Bloque, "segura": Bloque | None}` con `Bloque = {"label": str, "respuesta": str, "peor": float, "caen": [[nombre, prob]]}` (`caen` sólo prob ≥ 0,3; lista vacía si `outcome` falla). `bestLabel`/`best` pasan a ser la jugada segura cuando la franja es `arriesgada` o `fallo`; se añade `"masValor": label` con la de más valor.

- [ ] **Step 1: Write the failing tests** (sin motor: `_valorar` se prueba con una tabla fija y un `res` mínimo; el bloque de `outcome` con un motor falso que devuelve `{"ok": False}`):

```python
def test_valorar_usa_la_tabla_de_finales(app_falsa):      # Review Focus: finales
    v = app_falsa.valorar_con(tabla_un_turno=M1, tabla_final=M2, mine=1)
    assert v["riesgo"]["segura"] == segura_esperada(M2)

def test_arriesgada_no_baja_el_rating(tmp_path):
    r = Rating(tmp_path / "rating.json")
    antes = r.data["tactico"]["r"]
    r.update("tactico", difficulty=1600, points=60, sin_bajar=True)
    assert r.data["tactico"]["r"] >= antes

def test_outcome_falla_sin_romper(app_falsa):             # Review Focus: modo realista
    b = app_falsa.bloque_peor(fila=1, col=2)
    assert b["caen"] == [] and b["respuesta"]
```

(`app_falsa` es un fixture del propio test que construye `App` con `pool` falso; el implementador decide cómo, sin arrancar Showdown.)

- [ ] **Step 2: Run** `python3 -m pytest -q tests/test_riesgo_app.py` → FAIL.
- [ ] **Step 3: Implement:**
  - En `_valorar`, con `Mx = exp_res["matrix"]` y `q_exp`: `R = V.riesgo_tabla(Mx, q_exp, valid, mine)`; `t = V.veredicto_riesgo(tone, prudent, R["riesgo"], pts)`; si `t`, sustituye `verdict, tone, pts` y guarda `"riesgo"`.
  - En `_evaluate`: si la franja es `arriesgada`, `rating.update(..., sin_bajar=True)`. Si es `arriesgada` o `fallo`, la recomendada (`best` para la presentación, `why`, `out_best`, `core`, `ultima` y el error guardado en «Repasar errores») es `R["segura"]`; añade `masValor`. Describe el peor caso de la tuya y de la segura con `self.pool.main.call("outcome", state=worlds[0], ours=..., theirs=[{"choice": ..., "w": 1}], seeds=6)`.
  - La comprobación a dos turnos sigue actuando sólo sobre errores por valor.
- [ ] **Step 4: Run** `python3 -m pytest -q` → todo verde (los 134 de antes + los nuevos).

### Task 3: Mostrarlo en el resultado

**Files:**
- Modify: `web/js/03-posiciones.js` (`showResult`), `web/js/06-partidas.js` (análisis de partidas y «Mis dudas»: reutilizar el mismo bloque), `web/app.css`
- Test: captura con Playwright (`/tmp/riesgo/cap.py`, script de trabajo) en las tres resoluciones

**Interfaces:**
- Consumes: `r.riesgo` y `r.masValor` (Task 2).
- Produces: `riesgoHTML(r) -> string` en `03-posiciones.js` (lo usan 03 y 06).

- [ ] **Step 1:** `riesgoHTML(r)`: si `r.riesgo` y su franja no es `segura`, un bloque «Peor caso» con dos líneas: «Tu jugada: si el rival hace *respuesta* → caen *X (83 %)*» y «La segura (*label*): si el rival hace *respuesta* → no cae nadie / caen …». En `arriesgada`, una nota: «No baja el rating». Si la franja es `segura` no se pinta nada.
- [ ] **Step 2:** Insertarlo en `showResult` bajo el veredicto y en el resultado de «Analizar partida» y «Mis dudas».
- [ ] **Step 3: Verificar:** forzar con `/tmp/riesgo/cap.py` una posición con franja `arriesgada` (o inyectar `r.riesgo` de ejemplo en el navegador) y capturar en 1920×960, 1366×658 y 853×480: `document.documentElement.scrollHeight <= innerHeight` y sin errores de página; «Otra vez» y «Mis dudas» muestran el bloque y no cambian el rating (Review Focus).

### Task 4: Medirlo

**Files:**
- Create (de trabajo, fuera del repo): `/tmp/riesgo/medir.py`
- Modify: `docs/MANUAL_ES.md` (resultados), `docs/superpowers/specs/2026-12-11-riesgo-design.md` (umbrales si cambian)

- [ ] **Step 1:** Prueba de revisión A/B en el PC por tandas (como `ab_tanda.py`): `ROOBOT_SIN_RIESGO=1` frente a sin ella, semillas fijas. Anotar errores falsos y aciertos (de 52 y de 3) y cuántos «arriesgada»/«fallo por riesgo» salen.
- [ ] **Step 2:** Prueba objetiva con el banco limpio (100 partidas de M-D, ya en `/tmp/val/replays`): por decisión, riesgo de la jugada del jugador; ¿los jugadores cuyas jugadas tienen más riesgo pierden más a menudo? Informe con margen de error.
- [ ] **Step 3:** Si una de las dos pruebas sale en contra, parar y contárselo al usuario antes de instalar.

### Task 5: Documentar e instalar

**Files:**
- Modify: `docs/MANUAL_ES.md`, `README.md` y `docs/README_EN.md` (una línea), `vgclab/app.py` y `web/js/01-base.js` (`APP_VERSION = "65"`)

- [ ] **Step 1:** Manual: qué significa cada franja, el bloque «Peor caso» y los resultados de la Task 4.
- [ ] **Step 2:** `python3 -m pytest -q`, `node --test tests/js/*.test.js` y el recorrido de pantallas (`/tmp/crawl.py`) sin errores.
- [ ] **Step 3:** Empaquetar, instalar en el PC (comprobar antes que las diferencias son sólo las nuestras), pasar las pruebas allí y **preguntar al usuario si hace commit**.
