# Más certeza contra el meta · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pesar los equipos del meta por fecha y puesto, medir las leads contra 30 rivales con más simulaciones y
usar varios sets por Pokémon en «Cuidado con» y en «Ajustar SP».

**Architecture:** Un módulo nuevo y pequeño (`vgclab/pesos_meta.py`) calcula el peso de cada equipo; `vgclab/app.py`
lo usa en `_frecuencias_meta`, `_sets_meta` (que pasa a dar variantes), `_ficha_rivales`, `_build_ficha_equipo`,
`amenaza_de` y `proponer_sp`. El motor (`engine/sp.js`) acepta una etiqueta por objetivo.

**Tech Stack:** Python 3, Node (Showdown compilado), JS sin frameworks.

**Spec:** `docs/superpowers/specs/2026-12-16-meta-mas-certeza-design.md`

## Global Constraints

- Peso reciente: `0.5 ** (días / 30)`, días = fecha más nueva de los descargados − fecha del equipo; sin fecha → 1.
- Peso puesto: Champion/1st ×2; Runner Up/2nd ×1.7; Top 4/3rd/4th ×1.5; Top 8/5th–8th ×1.3; Top 16/9th–16th ×1.15; «Peak …» ×1.2; resto ×1.
- Ficha: 30 rivales, máx. 2 por pareja de Megas (nombre del equipo sin « (n)»), `lead_value` con `seeds=4`; `FICHA_V = 75`.
- Variantes: (objeto, habilidad, naturaleza) con ≥ 25 % del peso de ese Pokémon, hasta 3, ordenadas por peso.
- **Nunca hacer commit sin preguntar.** Nada se borra. Sin scroll de página a 1920 × 960 y 1366 × 658.
- `APP_VERSION` pasa a "75".

## Review Focus

- Equipos sin datos de la hoja (sin `_equipos.json` o sin fecha): peso 1, nada falla.
- Menos de 30 equipos descargados (o todos de la misma pareja): se usan los que haya, sin bucles ni errores.
- Pokémon con una sola variante: etiqueta = su nombre, igual que antes (los porqués no cambian).
- Fichas guardadas antes (v74): se rehacen al abrirlas y conservan las notas.
- Variante con un set ilegible para el motor: se salta, no rompe la ficha ni el ajuste.

---

### Task 1: Peso de cada equipo

**Files:** Create `vgclab/pesos_meta.py` · Test `tests/test_pesos_meta.py`

**Interfaces:**
- Produces: `factor_puesto(puesto: str) -> float`; `peso_equipo(meta: Optional[dict], mas_nueva: Optional[str]) -> float`
  (fechas `AAAA-MM-DD`); `fecha_mas_nueva(metas: Iterable[Optional[dict]]) -> Optional[str]`.

- [ ] Tests: `factor_puesto("Champion") == 2`, `"1st"` 2, `"Runner Up"` 1.7, `"Top 4"` 1.5, `"5th"` 1.3, `"12th"` 1.15,
  `"Peak 4th"` 1.2, `""` 1; `peso_equipo({"fecha": "2026-11-14", "puesto": "Champion"}, "2026-12-14") == 1.0` (30 días × 2);
  `peso_equipo(None, "2026-12-14") == 1`; `peso_equipo({"fecha": "x"}, "2026-12-14") == 1`; `fecha_mas_nueva([None, {"fecha": "2026-12-01"}, {"fecha": "2026-12-04"}]) == "2026-12-04"`.
- [ ] Ver fallar, implementar, ver pasar: `python3 -m pytest -q tests/test_pesos_meta.py`.

### Task 2: Pesos en la app y variantes

**Files:** Modify `vgclab/app.py` · Test `tests/test_meta_pesado.py`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `App._pesos_meta() -> Dict[str, float]` (ruta → peso; equipos «mios» fuera), con caché por la misma firma que `_sets_meta`.
  - `_frecuencias_meta()` y `_sets_meta()` ponderados; `_sets_meta()[base]` añade
    `"variantes": [{"set": dict, "parte": float}]` (≥ 0,25, hasta 3, mayor primero). `"set"` y `"pct"` siguen igual de nombre.
  - `_ficha_rivales(team)` → hasta 30 rutas: por peso (mayor primero), máx. 2 por nombre de equipo sin « (n)».
  - `FICHA_RIVALES = 30`; `lead_value` con `seeds=4`; en `_build_ficha_equipo`, `q` = media ponderada por el peso del rival
    (`entry["pesos"]`, lista paralela a `setups`); `FICHA_V = 75`.
  - `amenaza_de(team, especie)` prueba cada variante y devuelve la más peligrosa (`hits`, luego suma de `dmg6`) con
    `"variante": "<objeto>"` si el Pokémon tiene más de una.
  - `proponer_sp`: un objetivo por variante `{"set", "pct": pct × parte, "nombre": "Especie (Objeto)" o "Especie"}`.

- [ ] Tests (con `team_files`, `nombres` y motor simulados como en `test_ajustar_sp.py`):
  - `test_frecuencia_ponderada`: dos equipos, uno Champion con Garchomp, otro sin puesto sin Garchomp → frecuencia de Garchomp = 2/3.
  - `test_variantes`: 4 equipos con Garchomp: 2 Scarf, 1 Life Orb, 1 Sitrus → variantes Scarf (0,5), Life Orb (0,25), Sitrus (0,25); con 5 equipos y 1 Sitrus (0,2) → Sitrus fuera.
  - `test_rivales_30_y_tope_por_pareja`: 40 equipos en 10 parejas → 20 rivales (2 por pareja) y los de más peso primero; con 3 equipos → 3.
  - `test_objetivos_sp_por_variante`: Garchomp 30 % con dos variantes 0,6/0,4 → objetivos con `pct` 18 y 12 y nombres «Garchomp (Choice Scarf)», «Garchomp (Life Orb)»; Pokémon de una variante → nombre «Primarina».
  - `test_amenaza_elige_la_variante_mas_peligrosa`: el motor simulado devuelve más daño para la variante 2 → sale ella y `variante` es su objeto.
  - `test_ficha_vieja_se_rehace`: ficha guardada con `v: 74` y notas → `ficha_start` la rehace (no la sirve de caché).
- [ ] Ver fallar, implementar, ver pasar: `python3 -m pytest -q -p no:cacheprovider` (todo).

### Task 3: Etiqueta por objetivo en el motor

**Files:** Modify `engine/sp.js` · Test `tests/js/sp.test.js`

**Interfaces:** `optimizar` acepta `objetivos[i].nombre` (opcional): se usa como `foe` en razones y en las claves de `memo`.

- [ ] Test `dos variantes del mismo Pokémon son dos objetivos`: Garchomp Scarf y Garchomp Life Orb con nombres distintos →
  `objetivosDe` devuelve dos `vel` con `suya` distinta y `foe` igual a cada nombre.
- [ ] Ver fallar, implementar, ver pasar: `node --test tests/js/*.test.js`.

### Task 4: «Cuidado con» enseña la variante; comprobar e instalar

**Files:** Modify `web/js/09-ficha.js` (la fila de cada amenaza: «con <objeto>» si hay `variante`), `web/js/01-base.js`,
`docs/MANUAL_ES.md` (las tres mejoras en la sección de Mi equipo / Ajustar SP).

- [ ] Prueba de interfaz en `tests/js/interfaz.test.js`: el JS de la ficha usa `variante`.
- [ ] Medir en el contenedor: ficha nueva (30 rivales) y Ajustar SP con variantes, con los equipos del usuario. Playwright
  de la ficha y del panel a 1920 × 960 y 1366 × 658: sin errores ni scroll.
- [ ] Revisión final por otro asistente; arreglar lo importante con pruebas que fallen primero.
- [ ] Instalar en el PC con el procedimiento de siempre, pruebas allí, y **preguntar** el commit «v75: más certeza contra el meta».
