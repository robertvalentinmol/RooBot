# Ajustar SP al meta · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un botón «Ajustar SP al meta» que propone, para cada Pokémon de un equipo, el reparto de SP que cumple más
objetivos frente a los sets más usados de la regulación, explica qué gana y qué pierde, y lo aplica.

**Architecture:** El cálculo va entero en el motor Node (`engine/sp.js`, comandos `sp_optimo` y `sp_aplicar`): se
monta cada duelo una vez y se cambian sus stats a mano para probar repartos sin reconstruir la batalla. Python
(`vgclab/app.py`) prepara los objetivos con `_sets_meta()` y guarda; la web (`web/js/13-sp.js`) enseña el panel.

**Tech Stack:** Node (Pokémon Showdown compilado en `server/`), Python 3 (http.server propio), JS sin frameworks.

**Spec:** `docs/superpowers/specs/2026-12-15-ajustar-sp-design.md`

## Global Constraints

- Responder en español; textos de la app en español; porcentajes fáciles.
- SP: 66 en total, máximo 32 por stat (`vgclab/importar.py:17`).
- Objeto, habilidad y movimientos nunca cambian. La naturaleza sólo si el usuario marca «Cambiar también la naturaleza».
- Objetivos: Pokémon en ≥ 5 % de los equipos descargados (no «mios»), con su set más usado; peso = su % de uso.
- Nada se borra: la versión anterior de un equipo va a `_a_borrar/equipos/<AAAAmmdd-HHMMSS>_<archivo>`.
- **Nunca hacer commit sin preguntar.** Los pasos «Commit» de abajo son «dejar listo y preguntar al final».
- Sin scroll de página a 1920 × 960 y 1366 × 658; el panel se desplaza por dentro.
- `APP_VERSION` pasa a "74" (`vgclab/app.py`, `web/js/01-base.js`).

## Review Focus

- Pokémon sin ataques (sólo apoyo): sin objetivos de daño; el reparto sale sólo de velocidad y aguante, sin errores.
- Equipo con Espacio Raro y Pokémon lento (base Velocidad ≤ 60): ningún objetivo de velocidad y la propuesta no sube Velocidad.
- Un Pokémon del meta igual que el propio (espejo): se trata como cualquier otro objetivo (empate de velocidad no cuenta como «más rápido»).
- Paste con enlace de pokepast.es sin internet: el error amable de siempre, no una traza.
- Equipo cuyo reparto actual ya es el mejor: «Ya está bien así», y aplicar sin cambios no mueve nada a `_a_borrar`.

---

### Task 1: Optimizador en el motor

**Files:**
- Create: `engine/sp.js`
- Modify: `engine/engine.js` (registrar `sp_optimo` y `sp_aplicar` junto a `fill_spreads`)
- Test: `tests/js/sp.test.js` (equipos de `tests/equipos/`, `skip` sin Showdown como en `consulta.test.js`)

**Interfaces:**
- Consumes: `makeDuel`, `rollsFor`, `moveInfo`, `stats` de `engine/damage.js`; `PS`, `dexFor`, `normSet`, `toID` de `engine/sim.js`.
- Produces:
  - `optimizar({team, objetivos, naturaleza=false, format}) -> {mons: Mon[]}` con
    `team`: sets importados (6), `objetivos`: `[{set, pct}]`.
    `Mon = {species, actual: {evs, nature}, propuesto: {evs, nature}, igual: bool, puntos: {actual, propuesto},
    razones: [{tipo: 'vel'|'aguanta'|'ko1'|'ko2', foe, pct, move, antes, despues, gana: bool}]}`
    (`antes`/`despues`: para `vel` booleanos; para el resto, tiradas de 16 que cumplen).
  - `aplicar({text, cambios: [{i, evs, nature}]}) -> {text}`: importa, cambia SP y naturaleza del índice `i`, exporta.
  - Comandos del motor: `sp_optimo` → `optimizar`, `sp_aplicar` → `aplicar`.

- [ ] **Step 1: Write the failing tests** en `tests/js/sp.test.js`:
  - `respeta 66 y 32`: para cada `mon.propuesto.evs`, suma ≤ 66 y cada valor 0–32.
  - `velocidad justa`: atacante con un único objetivo cuya Velocidad se supera con k SP → `propuesto.evs.spe === k`
    (calcular k con `damage.stats`); y `razones` contiene `{tipo: 'vel', gana: true}` de ese objetivo.
  - `espacio raro`: equipo `tests/equipos/trick_room.txt`, su Pokémon de base Velocidad ≤ 60 → sin razones `vel` y `propuesto.evs.spe <= actual.evs.spe`.
  - `sin ataques`: un set sólo con movimientos de estado → sin razones `ko1`/`ko2` y sin excepción.
  - `ya óptimo`: aplicar `optimizar` dos veces (la segunda con los SP propuestos) → `igual === true` en todos.
  - `aplicar`: `aplicar({text, cambios:[{i:0, evs:{hp:32,atk:2,def:0,spa:0,spd:0,spe:32}}]})` → el texto exportado tiene `EVs: 32 HP / 2 Atk / 32 Spe` y el resto del set igual.

- [ ] **Step 2: Run and see them fail**
  Run: `node --test tests/js/sp.test.js` — Expected: FAIL (`Cannot find module '../../engine/sp'`).

- [ ] **Step 3: Implement `engine/sp.js`**
  Algoritmo (lo que la firma no decide):
  1. Tabla de stats por SP: para k = 0..32, `stats({set con todos los evs = k, mega: true})` → `tabla[stat][k]`
     (forma Mega si lleva su piedra). Con `naturaleza`, una tabla por naturaleza candidata: la actual y las
     4 que suben el ataque que usa (o Velocidad) y bajan el que no usa (Adamant, Jolly, Modest, Timid; Brave/Quiet
     si el equipo lleva Trick Room).
  2. Objetivos por rival `o` (de `objetivos`, saltando especies sin set):
     - `vel`: velocidad de `o` (su tabla con sus SP, ×1,5 con Choice Scarf; la propia también). k mínimo con
       `propia[k] > suya`; sólo si k ≤ 32. Ninguno si el equipo tiene `trickroom` y la base Velocidad ≤ 60.
     - `aguanta`: mejor ataque de `o` contra el propio (más daño medio con los SP actuales; `spread` por defecto de
       `moveInfo`). Un `makeDuel` por par; para cada (PS, Def o DefEsp) en pasos de 2, cambiar
       `def.maxhp`, `def.hp` y `def.storedStats.def|spd` y contar tiradas de `rollsFor` (sumando golpes en
       multigolpe) que dejan con vida. Sólo cuenta si el recuento cambia entre 0 y 32 SP.
     - `ko1`/`ko2`: mejor ataque propio contra `o` (con los SP reales de `o`); para cada k de ataque, cambiar
       `att.storedStats.atk|spa` y contar tiradas con KO de un golpe (y, si no, de dos: `2 × tirada ≥ PS`).
       Sólo cuenta si cambia entre 0 y 32.
  3. Puntuación de un reparto = Σ `pct` × (vel cumplido ? 1 : 0) + Σ `pct` × tiradas/16 (aguanta) +
     Σ `pct` × (ko1/16 + 0,5 × ko2/16).
  4. Búsqueda: Velocidad ∈ {0, cada k de `vel`, 32}; ataque usado ∈ {0, cada umbral de tirada de `ko`, 32}
     (los dos ataques si usa físicos y especiales); el resto entre PS/Def/DefEsp en pasos de 2 con suma ≤ 66.
     Lo que sobre (≤ 1 por stat) a PS. Empate: el más parecido al actual, luego más PS.
  5. `igual = puntos.propuesto <= puntos.actual + 0,005 × Σ pesos` (entonces `propuesto = actual`).
  6. `razones`: objetivos cuyo resultado cambia entre actual y propuesto, ordenados por `pct` × cambio; máx. 4.

- [ ] **Step 4: Register the commands and run the tests**
  Run: `node --test tests/js/*.test.js` — Expected: todos PASS (los 21 de antes + los de `sp.test.js`).
  Medir: un equipo de 6 debe tardar < 10 s en el contenedor (`console.time` en una prueba aparte, no se deja).

- [ ] **Step 5: Leave ready; no commit**

### Task 2: Proponer y aplicar desde la app

**Files:**
- Modify: `vgclab/app.py` (métodos y rutas; `APP_VERSION = "74"`)
- Test: `tests/test_ajustar_sp.py`

**Interfaces:**
- Consumes: comandos `sp_optimo`, `sp_aplicar`, `import`, `validate` del motor; `_sets_meta()`; `team_files()`.
- Produces:
  - `App._preparar_equipo(source: str) -> (text: str, notas: List[str], pid: str)`: lo que hoy hace `add_team` antes de
    guardar (enlace o texto, adaptar, normalizar, validar, SP estimados). `add_team` pasa a usarlo, sin cambiar su respuesta.
  - `App.proponer_sp(path: str = "", source: str = "", naturaleza: bool = False) -> {texto, mons, objetivos: int}`.
    Con `path`: un equipo «mios»; con `source`: un paste (enlace o texto).
  - `App.aplicar_sp(texto: str, cambios: List[dict], path: str = "") -> {texto, path?}`.
    Valida el resultado; con `path`, mueve el archivo actual a `_a_borrar/equipos/<sello>_<nombre>.txt`, escribe el
    nuevo con el mismo nombre y pone a `None` la ficha en caché de ese equipo. Sin `cambios`, no toca nada.
  - Rutas POST: `/api/sp/proponer` `{path|source, naturaleza}` y `/api/sp/aplicar` `{texto, cambios, path?}`; errores
    `ValueError` → 400 con `{"error": mensaje}`, como `/api/team/add`.

- [ ] **Step 1: Write the failing tests** (motor simulado con un `pool.main.call` falso, como en `test_mi_equipo_v71.py`):
  - `test_objetivos_del_meta`: `_sets_meta` falso con pct 30, 5 y 4 → `sp_optimo` recibe 2 objetivos con `pct` 30 y 5.
  - `test_aplicar_mueve_la_version_anterior`: equipo en `teams/`, `aplicar_sp(texto, [cambio], path)` → el archivo
    nuevo tiene el texto del motor y la versión anterior está en `_a_borrar/equipos/` con su contenido intacto.
  - `test_aplicar_sin_cambios_no_mueve_nada`.
  - `test_aplicar_invalido`: `validate` falso con `ok: False` → `ValueError` y el archivo original intacto.
  - `test_proponer_paste_sin_internet`: `fetch_paste` que falla → `ValueError` con el mensaje de siempre.
  - `test_add_team_igual_que_antes`: la respuesta de `add_team` no cambia tras el refactor.

- [ ] **Step 2: Run and see them fail** — Run: `python3 -m pytest -q tests/test_ajustar_sp.py` — Expected: FAIL (`AttributeError: proponer_sp`).

- [ ] **Step 3: Implement** los métodos y rutas de **Interfaces**.

- [ ] **Step 4: Run all tests** — Run: `python3 -m pytest -q -p no:cacheprovider` — Expected: todos PASS.

- [ ] **Step 5: Leave ready; no commit**

### Task 3: Panel «Ajustar SP al meta»

**Files:**
- Create: `web/js/13-sp.js` (y su `<script>` en `web/index.html`, tras `12-consulta.js`)
- Modify: `web/js/09-ficha.js` (botón en la ficha junto a «Copiar para Showdown»; botón en el formulario de pegar de `drawAnadir`), `web/app.css`, `web/js/01-base.js` (`APP_VERSION = '74'`)

**Interfaces:**
- Consumes: `/api/sp/proponer`, `/api/sp/aplicar`; `api()`, `ic()`, `spriteImg`/sprites que ya usa la ficha; `enterPlan('ficha')`.
- Produces: `abrirSP({path} | {source, alAplicar: (texto) => void})`.

- [ ] **Step 1: Write the failing test** en `tests/js/interfaz.test.js` (como las pruebas de interfaz existentes):
  `abrirSP` existe y `textoRazon({tipo:'vel', foe:'Garchomp', pct:31, gana:true})` === `'Más rápido que Garchomp (31 % de los equipos)'`;
  `textoRazon({tipo:'aguanta', foe:'Charizard-Y', move:'Draco Meteor', despues:15, antes:9, gana:true})` === `'Aguanta Draco Meteor de Charizard-Y 15 de 16 veces (antes 9)'`;
  `textoRazon({tipo:'ko2', foe:'Primarina', despues:16, gana:true})` === `'KO en 2 golpes a Primarina siempre'`.

- [ ] **Step 2: Run and see it fail** — Run: `node --test tests/js/interfaz.test.js` — Expected: FAIL.

- [ ] **Step 3: Implement**
  - Ventana sobre la página (como `.sem-modal`): cabecera «Ajustar SP al meta» con «N Pokémon del meta como
    objetivo», casilla «Cambiar también la naturaleza» (vuelve a pedir la propuesta), línea gris «No tiene en
    cuenta Intimidación, Refuerzo ni pantallas.», 6 tarjetas en 3 × 2 (2 × 3 si no cabe) y abajo Cancelar / Aplicar.
  - Tarjeta: sprite y nombre; 6 filas de barras (PS, Atq, Def, AtE, DfE, Vel) con actual (gris) y propuesto
    (dorado) y los números; naturaleza si cambia; hasta 4 razones (verde gana, rojo pierde); casilla «Usar»
    marcada si `!igual`; si `igual`, «Ya está bien así» y sin casilla.
  - Aplicar: `cambios` = tarjetas marcadas. Con `path`: guarda, cierra y `enterPlan('ficha')`. Con `source`:
    llama a `alAplicar(texto)`, que pone el texto ajustado en el cuadro de pegar (el usuario añade como siempre).
  - Mientras calcula: «Calculando… (unos segundos)» con el spinner de siempre; errores en rojo dentro del panel.

- [ ] **Step 4: Run tests and look at it**
  Run: `node --test tests/js/*.test.js` (PASS) y un barrido de Playwright de la ficha con el panel abierto a 1920 × 960
  y 1366 × 658: sin errores de JS, sin 4xx/5xx inesperados, `scrollHeight === clientHeight`.

- [ ] **Step 5: Leave ready; no commit**

### Task 4: Comprobar con los equipos del usuario e instalar

**Files:**
- Modify: `docs/MANUAL_ES.md` (una sección corta «Ajustar SP al meta (v74)»)

- [ ] **Step 1:** En el contenedor, `proponer_sp` para Froslass + Latios, Metagross + Regieleki y Raichu-Y + Latias:
  revisar que las razones tienen sentido (ningún objetivo absurdo, velocidades bien) y anotar lo que salga raro.
- [ ] **Step 2:** Pruebas completas: `python3 -m pytest -q -p no:cacheprovider` y `node --test tests/js/*.test.js` — todo PASS.
- [ ] **Step 3:** Instalar en el PC con el procedimiento de siempre (tar → `device_commit_files` → extraer en `~/v74` →
  `diff` con `tr -d '\r'` → `tar xzf --overwrite` → .tgz a `_a_borrar/tmp/`) y repetir las pruebas allí.
- [ ] **Step 4:** Contar al usuario el resultado con un ejemplo real de sus equipos y **preguntar** si hace el commit
  «v74: ajustar SP al meta».
