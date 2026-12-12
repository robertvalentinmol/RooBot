# Plan v68 · nota del team preview por riesgo

Diseño: `docs/superpowers/specs/2026-12-12-teampreview-nota-riesgo-design.md`.

1. `vgclab/explicar.py`: `riesgo(tb, S, L, presence, leads)` (4 + lead, Mega que menos deja) y
   `explicar_riesgo(...)` (líneas del «Por qué» y del detalle). Tests: `tests/test_tp_riesgo.py`.
2. `vgclab/app.py`:
   - `_franja_tp(loss)` con umbrales 0,5 / 1 y puntos `100·(1 − pérdida/2,5)`, mínimo 90 si correcta.
   - `_riesgos(setup, options, cover, leadv)`: riesgo de las 90 y orden (riesgo, −cobertura, −turno 1).
   - `_preview_eval_full`: nota y recomendada por riesgo; simulaciones sólo como información (`simInfo`);
     ranking por riesgo; dificultad por opciones correctas; `_tp_guardar` con el riesgo.
   - `_resumen_preview` nuevo (diferencia principal de agujeros).
   - «No me convence»: `duda_tp(pid, nota)` → `logs/dudas_tp.json`; ruta `/api/duda_tp`.
   - Quitar `_recomendada` (la de v66) y su test; reescribir `test_tp_nota.py` y `test_tp_resumen.py`.
3. `web/js/04-teampreview.js`: veredicto con riesgo, recuadro «Riesgo», línea de simuladas, «No me convence»,
   «La última vez» con el riesgo. CSS en el mismo estilo que `.ag`.
4. `APP_VERSION` 68 en `vgclab/app.py` y `web/js/01-base.js`.
5. Capturas 1920×960, 1366×658 y 853×480 sin scroll de página.
6. Instalar en el PC (tar → diff → extraer → pytest y node --test) y preguntar por el commit.
