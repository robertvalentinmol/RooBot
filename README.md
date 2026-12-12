<p align="center">
  <img src="web/img/roobot.png" width="96" alt="Logo de RooBot">
</p>

<h1 align="center">RooBot</h1>

<p align="center">
  <b>Entrenador táctico para el Pokémon competitivo de dobles (VGC · Pokémon Champions, Reg M-D).</b><br>
  Convierte posiciones reales de combate en ejercicios, resuelve cada una como un juego de movimientos simultáneos
  sobre el simulador real y te explica cuál era la mejor jugada y por qué.
</p>

<p align="center">
  <img src="docs/img/inicio.jpg" width="900" alt="Página de inicio de RooBot">
</p>

> Manual completo: [docs/MANUAL_ES.md](docs/MANUAL_ES.md) · English version: [docs/README_EN.md](docs/README_EN.md).
> RooBot es una **herramienta de entrenamiento**: funciona solo en tu ordenador y nunca juega en el ladder ni en torneos.

---

## Qué hace

| | |
|---|---|
| **Posiciones críticas** | Posiciones reales (lead, medio juego y final) que salen de partidas internas con tu equipo, solo las que importan: la jugada que más tienta pierde mucho, o casi todo es peor que la mejor. El combate tiene un estilo parecido al de Pokémon Champions: placas con el sprite, el objeto siempre a la vista, ataques con su eficacia contra cada rival y un recuadro de detalle con cambios de estadísticas, velocidad y debilidades. Eliges movimiento y objetivo para tus dos Pokémon y recibes un veredicto, la mejor jugada y sus razones casi al momento (la app calcula mientras piensas). Si tu jugada vale casi lo mismo que otra pero te expone más cuando el rival te lee, te avisa con su **peor caso** (quién cae con la tuya y con la segura), sin bajarte la nota. |
| **Team preview** | Eliges tus 4 y tu lead contra un equipo real de torneo. Lo que trae el rival se predice con lo que hacen los jugadores en partidas reales (acierta su lead 25 de cada 100 veces; antes, 10). Se simulan partidas enteras con cada selección y la nota va en victorias reales estimadas (con partidas reales se midió que el turno 1 y la cobertura no predicen quién gana); te dice cuál recomienda, por qué y, sin nota, los agujeros de la tuya: a quién no gana nadie, quién puede con 3 de tus 4 y quién es más rápido. Con Bo3. La hoja muestra estadísticas con SP (las del rival, en rango de 0 a 32 SP), los leads de tu ficha y lo que elegiste la última vez contra ese equipo. |
| **Tus partidas** | Tus repeticiones de Showdown se buscan solas (o pegas un enlace) y se reconstruye y evalúa cada turno (✓ / ?! / ✗), usando solo lo que podías ver en esa partida (hoja abierta, sin stats ocultos). |
| **Consulta** | Tabla de velocidades del meta, con tus Pokémon marcados y variantes como Choice Scarf, Liviano o habilidades de clima, y calculadora de daño con rangos según los SP que no se ven del rival. |
| **Mi equipo** | La ficha de tu equipo contra el metajuego: leads, amenazas, velocidades, notas y la hoja para el torneo. |
| **Ciclo de aprendizaje** | Una sesión diaria de 15 minutos que se monta sola con tus errores (repaso espaciado), tu punto débil (proteger, Fake Out, objetivo, Mega…) y las amenazas de tu equipo; un rating tipo Elo, consejo del día y medallas. |
| **«No me convence»** | Si un veredicto no te cuadra, lo guardas. En «Mis dudas» la app lo vuelve a analizar más a fondo (más sets posibles del rival, más tiradas y dos turnos) y tú decides quién tenía razón. Esos casos sirven para medir cualquier cambio de la lógica. |
| **PC ↔ AYN Thor** | El progreso se sincroniza por la wifi de casa y en la Thor se juega con el mando. Funciona sin internet y tiene ajustes de accesibilidad (contraste, colores para daltónicos, letra legible, tamaño de letra y de los Pokémon, sin animaciones). |

<p align="center">
  <img src="docs/img/posicion.jpg" width="49%" alt="Una posición de combate">
  <img src="docs/img/analisis.jpg" width="49%" alt="Análisis de una decisión">
</p>
<p align="center">
  <img src="docs/img/teampreview.jpg" width="49%" alt="Team preview">
  <img src="docs/img/consulta.jpg" width="49%" alt="Calculadora de daño">
</p>
<p align="center">
  <img src="docs/img/progreso.jpg" width="49%" alt="Mi progreso">
</p>

## Cómo funciona

```mermaid
flowchart LR
  UI["Interfaz web<br/>(JavaScript)"] <--> PY["Servidor de la app (Python)<br/>ejercicios · veredictos · ratings"]
  PY <--> POOL["Varios motores Node<br/>(JSON por stdio)"]
  POOL --> SD["Simulador de<br/>Pokémon Showdown"]
  PY --> J["Evaluador aprendido<br/>(engine/juez.json)"]
  PY --> X["Modelo de comportamiento<br/>(engine/experiencia.json)"]
```

- **Búsqueda de movimientos simultáneos.** Cada turno es un juego matricial. Un filtro rápido (daño esperado, amenazas de KO, control de velocidad) se queda con las mejores jugadas conjuntas de cada bando. Cada pareja se simula con el motor real de Showdown en varios **mundos posibles** (sets desconocidos, Pokémon aún sin revelar) y con varias semillas de azar. La matriz se resuelve con **regret matching+**. El resultado es una estrategia mixta, el valor de cada opción y lo que se espera que juegue el rival. Cuando quedan 2 Pokémon o menos por bando, un **resolutor de finales** juega la partida hasta el final.
- **Comprobación a dos turnos.** Antes de llamar «error» a una jugada, la app la vuelve a valorar mirando dos turnos (tu jugada y las 3 mejores, contra las respuestas del rival). Si el error no se confirma, el veredicto es «Dudosa» y no cuenta como fallo.
- **Información oculta como en un torneo.** Lo que no se ve del rival (stat points, habilidad, objeto, movimientos) se completa con el **set real más parecido** entre los equipos importados de torneos de la regulación (173 en M-D), nunca con el set verdadero.
- **Evaluador de posiciones aprendido.** Es un modelo logístico **por fase de la partida** sobre el evaluador escrito a mano, con 28 rasgos (vida, control de velocidad, amenazas, estados, pantallas, Mega por usar, presión desde el banquillo…), restricciones de signo y regularización hacia el evaluador original. El actual se entrenó en diciembre de 2026 con **20.636 posiciones de 1.408 partidas de Reg M-D** (260 de ellas de 1500+). En datos que no vio acierta el ganador el **75,3 %**, frente al 70,4 % del evaluador escrito a mano y el 72,0 % del anterior aprendido. Solo se activa si predice mejor que el que hay.
- **Modelo de «experiencia».** Es un logit condicional que aprende lo que eligen los jugadores fuertes (49 rasgos por opción), entrenado con **46.468 decisiones** de jugadores de 1300+ (octubre de 2026). Acierta la jugada exacta el 34 % de las veces, frente al 31 % del filtro heurístico y el 14 % del azar. En cada análisis aparece como «lo que suelen jugar los fuertes aquí».

## Medirlo con honestidad

Lo más interesante del proyecto no fue la búsqueda, sino **comprobar si los consejos son correctos**:

1. **Bancos de prueba fijos.** Son repeticiones que nunca se usan para aprender, con semillas fijas, así que dos versiones se comparan decisión a decisión.
   - Banco con hojas abiertas (25 partidas de 1500+ de M-D): RooBot elige la misma jugada que el jugador en el **79 %** de 390 decisiones (72 % con el evaluador anterior; diciembre de 2026).
   - **Banco limpio** (100 partidas de M-D con hojas abiertas, de 1300+ porque en ladder casi nadie juega con la hoja abierta): **73 %** la misma jugada, **23 %** otra pero aceptable y **4 %** «error», en 1.664 decisiones. Se reparte en «ajuste», que se puede estudiar, y «examen», que solo se cuenta.
2. **Revisión humana.** El acuerdo no dice quién se equivocó, si la app o el jugador. Por eso revisé a mano **55 decisiones** de jugadores de 1500+ (Reg M-C) que la app marcaba como error. La app solo tenía razón en el **5 %**; en el 53 % la tenía el jugador y en el 42 % valían las dos.
3. **Diagnóstico y arreglo.** Los errores falsos se concentraban cuando el jugador hacía una jugada *de plan* (proteger, cambiar, estados, control de velocidad) y la app prefería atacar: acertó 1 de 28. Es el punto débil típico de mirar un solo turno. Esos casos se marcan ahora como **«discutible»**, y los errores dudosos se comprueban a dos turnos. En esa revisión, la app llamaba «error» a 21 de las 52 jugadas buenas en octubre; hoy, a entre 10 y 15 según las tiradas. De los 3 casos en que tenía razón la app, mantiene 1.
4. **Lo que queda.** Los errores falsos que quedan casi nunca son jugadas de plan: son **a qué rival atacar** o **con qué ataque**. Ahí falla lo que la app supone que hará el rival (a quién protegerá o cambiará), no la profundidad. Es lo siguiente que hay que mejorar.
5. **Barreras de seguridad.** La revisión y las dudas juzgadas en la app son pruebas de regresión. Los experimentos automáticos que ajustan el evaluador tienen que mejorar el acuerdo en dos bancos independientes **y** no añadir errores falsos en la revisión.

Lo que probé y descarté porque las mediciones dijeron que no: buscar a dos turnos en todo el análisis (solo se usa para confirmar errores), ampliar esa comprobación a más jugadas y a las de plan (no cambió ningún caso de la revisión y tardaba un 18 % más), analizar la siguiente posición por adelantado (alargaba la espera al confirmar en equipos de 2 núcleos), un rival «robusto», un objetivo tipo TD y evaluadores con gradient boosting o redes neuronales (MLP).

## Cómo empezar (Windows)

Necesitas **Python 3.10+**, **Node.js 22+** y **Git**.

```bat
instalar.bat          :: descarga y compila la versión probada de Pokémon Showdown e instala numpy y pyyaml
app.bat               :: abre la app en http://127.0.0.1:8765 (solo en tu PC)
mantenimiento.bat     :: menú: equipos, sprites, evaluador, experimentos, experiencia, banco limpio, nueva regulación (R)
```

Pruebas automáticas (no necesitan el simulador): `pip install pytest` y `python -m pytest tests`; las del motor, `node --test tests/js`.

Los sprites no van en el repositorio. La app los descarga cuando los necesita; para tenerlos todos de antemano y jugar sin internet, usa **Ajustes → Preparar para jugar sin internet**.

En la **AYN Thor** (Android con Termux) se instala con `thor/instalar_termux.sh` y se actualiza con `thor/actualizar.sh`, que trae lo último de este repositorio. Los sprites y el progreso los coge del PC por la wifi de casa.

### Cambiar de regulación

La regulación activa (formato de Showdown, carpeta de equipos rivales y versión de Showdown probada) está en `regulacion.json`, y todo el programa la lee de ahí. Cuando salga una nueva, `mantenimiento.bat` → **R** actualiza Showdown, la registra, crea su carpeta de equipos e importa sus equipos con resultados en torneos (pestaña «Featured Teams» del VGCPastes Repository; la hoja y la pestaña también están en `regulacion.json`). Las repeticiones se buscan solas en Showdown con el formato nuevo. Los bancos de prueba van por regulación y las repeticiones se filtran por formato. Más detalles en el [manual](docs/MANUAL_ES.md#cambiar-de-regulación).

## Estructura

```
engine/     Node: Showdown, cálculo de daño, búsqueda, team preview, lector de repeticiones, modelo de comportamiento
vgclab/     Python: servidor de la app, calibración y aprendizaje, experimentos, importador, veredicto, sincronizar
web/        Interfaz: index.html, app.css, js/ (un archivo por pantalla), fonts/ (letras incluidas) y logo
thor/       Scripts para instalar y usar RooBot en la AYN Thor (Termux)
teams/      Tus equipos y los equipos importados de la regulación activa (teams/md)
tests/      Pruebas de Python (pytest) y del motor (node --test)
docs/       Manual completo, versión en inglés y capturas
```

Unas 19.400 líneas de código (Python ≈ 8.600, motor JavaScript ≈ 4.100, interfaz ≈ 6.700 entre JavaScript, CSS y HTML).

## Uso responsable

RooBot es para practicar y analizar. Todo funciona en tu ordenador (el servidor web solo escucha en 127.0.0.1; la sincronización con la Thor va por la red de casa y pide un código). Solo descarga repeticiones públicas, equipos y sprites, y nunca inicia sesión en Showdown ni juega por ti en el ladder ni en torneos.

## Aviso legal y licencia

El código está bajo [licencia MIT](LICENSE). Pokémon y todos los nombres relacionados son marcas de Nintendo, Game Freak y The Pokémon Company. Este es un proyecto de fans no oficial, sin relación con ellos ni con Smogon / Pokémon Showdown. Las capturas muestran sprites de Pokémon Showdown.
