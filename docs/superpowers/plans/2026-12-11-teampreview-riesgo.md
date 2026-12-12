# Team preview en victorias reales + agujeros — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (ejecución en línea, elegida por el
> usuario). Pasos con casillas (`- [ ]`).

**Goal:** que la nota del team preview salga sólo de las partidas simuladas en victorias reales estimadas y que los
agujeros de la selección se enseñen como información.

**Architecture:** cambia `_selection_scores`/`_afinar`/`_preview_eval_full` en `vgclab/app.py` (pesos, pérdida
real, franjas, recomendada) y añade `agujeros()` en `vgclab/explicar.py`; la pantalla en `web/js/04-teampreview.js`.

**Tech Stack:** Python 3 (pytest), JS del navegador, Playwright para capturas.

**Spec:** `docs/superpowers/specs/2026-12-11-teampreview-riesgo-design.md`

## Global Constraints

- Sin scroll de página en 1920×960, 1366×658 y 853×480.
- Textos en español; porcentajes fáciles.
- Nada se borra: a `_a_borrar`. Sin commit sin preguntar.
- `APP_VERSION` "66" en `vgclab/app.py` y `web/js/01-base.js`.

## Review Focus

- Selección con dos piedras Mega: los agujeros se miden con una sola Mega (la que menos deja).
- Rival con presencia < 20 %: no cuenta como agujero.
- Ninguna otra opción a menos de 2 puntos reales: la recomendada es la de más valor.
- Opciones sin tandas afinadas: la recomendada sólo se elige entre las mismas candidatas que hoy usa `_afinar`.
- Repasos y Bo3 (`review_id`, `bo3_game`): mismas claves en la respuesta, sin romper `_after_eval`.

---

### Task 1: Nota en victorias reales

**Files:** Modify `vgclab/app.py` (`SEL_W`, `_preview_eval_full`, `_resumen_preview`); Test `tests/test_tp_nota.py`

**Interfaces — Produces:** `App.SEL_W = (0.05, 1.0, 0.0)`; `App.REAL_POR_SIM = 1/7`;
`App._franja_tp(loss: float) -> Tuple[str, str, int, float]` (veredicto, tono, puntos, puntos reales perdidos),
donde `loss` es la diferencia de `total`.

- [ ] Test `test_franjas_tp`: `_franja_tp(0.0)` → tono good, 100 pts; `loss` con 1,9 reales → good y ≥ 90;
  2,5 reales → ok; 4,2 reales → bad; 15 reales → 0 pts. (`loss = real × 7 / 50`.)
- [ ] Test `test_turno1_solo_desempata`: con dos opciones de los mismos 4 y distinto lead, gana la de mejor lead; con
  distinto 4, una diferencia de turno 1 de 0,5 no supera una de partidas de 0,1.
- [ ] Ver fallar; implementar; ver pasar.
- [ ] La dificultad del rating usa `spread × 0,4` para quedar en la escala de antes (ruling si cambia).
- [ ] `_resumen_preview`: la frase de partidas añade «≈ N de cada 100 partidas reales»; la de turno 1 y la de
  cobertura sólo si su parte es la mayor (con pesos 0,05/0 casi nunca).
- [ ] pytest completo.

### Task 2: Agujeros y recomendada

**Files:** Modify `vgclab/explicar.py`, `vgclab/app.py`; Test `tests/test_tp_agujeros.py`

**Interfaces — Produces:** `agujeros(tb, S, presence, min_p=0.2) -> {"sin": [j], "puede": [{"j", "beats": [i]}],
"rapidos": [{"j", "lentos": [i]}], "peso": float}`; respuesta de `_preview_eval_full` con
`"agujeros": {"mine": {...}, "best": {...}}` y `"masValor": label | None`.

- [ ] Tests: rival al que nadie gana → en `sin`; rival que gana a 3 → en `puede`; rival con presencia 0,1 → fuera;
  dos piedras → se usa la Mega que menos agujeros deja; recomendada = la de menos peso entre las cercanas (< 2 reales),
  y la de más valor si no hay otra cercana.
- [ ] Ver fallar; implementar; ver pasar. pytest completo.

### Task 3: Pantalla

**Files:** Modify `web/js/04-teampreview.js`, `web/app.css`

- [ ] `agujerosHTML(r)`: bloque «Agujeros» con como mucho 3 líneas por selección («Nadie de tus 4 gana a X»,
  «Y puede con A, B y C», «Z es más rápido que A, B y C»); la recomendada al lado si es otra; si no hay, «Sin agujeros
  claros». Sin nota.
- [ ] Subtítulo: victorias simuladas + «≈ N puntos de cada 100 en partidas reales» frente a la mejor.
- [ ] «Mejor selección» → «Recomendada» cuando es la de menos agujeros y no la de más valor.
- [ ] `node --check`; capturas en los 3 tamaños, sin errores de página ni scroll de página.

### Task 4: Medir

- [ ] Con `logs/tp_historial.json` del PC: franja antigua (la guardada) frente a la nueva (desde `winMine`/`winBest`,
  aproximando Δpartida ≈ 2·Δvictorias). Informe: cuántas «mejorable» antes y ahora.
- [ ] Si la nueva deja casi todo en «correcta» (más del 90 %) o casi nada cambia, contárselo al usuario antes de
  instalar.

### Task 5: Documentar e instalar

- [ ] Manual (sección v66 con la tabla de la medición), línea del README (es/en), `APP_VERSION` 66.
- [ ] pytest, tests de node y rastreo; instalar en el PC comprobando antes las diferencias; preguntar por el commit.
