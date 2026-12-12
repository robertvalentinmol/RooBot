# RooBot — manual completo (español)

> Resumen del proyecto: [README](../README.md) · English: [README_EN](README_EN.md).

Laboratorio para entrenar **Pokémon VGC en Pokémon Champions** (la regulación activa está en `regulacion.json`; ahora, **Reg M-D**) en tu propio PC. Todo está en **la app** (`app.bat`): posiciones, decisiones críticas, team preview, análisis de tus repeticiones, velocidades y daños, la ficha de tu equipo (con la hoja para el torneo) y tu progreso. Se abre en el navegador, sólo en tu PC. El mantenimiento está en `mantenimiento.bat`.

Todo usa el **simulador real de Showdown** (mod `champions`): daño, Stat Points, Megas (incluidas las Mega Z), cambios de movimientos y habilidades de Champions son exactos. Las 16 tiradas de daño se han contrastado con `@smogon/calc`.

---

## 1. Contexto (lo que se investigó)

**mikumiku37 (Shao, octubre 2026).** Bot que llegó al #1 del ladder `[Gen 9 Champions] VGC 2026 Reg M-C` de Showdown (1857 Elo, 81,2 % GXE). Según su autor: transformer pequeño (~8,7 M parámetros) entrenado desde cero por self-play con PPO contra una liga de versiones pasadas, sin repeticiones humanas y con recompensa sólo al final; ~1.260 equipos públicos de torneo de Reg M-B/M-C; simulador propio en Rust ~650x más rápido que Showdown; 48,3 h en una RTX 5090 (~330 M partidas). En juego añade una búsqueda tipo AlphaZero de **un turno**: en 16 "mundos" muestreados construye la tabla de pagos de sus 8 mejores acciones conjuntas contra las 8 del rival y la resuelve como estrategia mixta (regret matching). No ha liberado ni el motor ni los pesos. Hubo además otro bot (Nessie123) que encabezó el ladder Bo3 con OTS.

**Lo que replica este proyecto:** la *arquitectura* (búsqueda de 1 turno sobre el simulador real con mundos, semillas, top-K x top-K y regret matching; red transformer con acción de la ranura 2 condicionada a la ranura 1; PPO + liga con muestreo PFSP; recompensa terminal). **Lo que no puede replicar en tu equipo:** la escala. Tu simulador es Showdown (no un motor Rust a medida), así que entrenarás muchas menos partidas. Por eso la app usa una función de valor heurística calibrada con repeticiones (sin red entrenada).

**Marcus Koh (Calculus, Singapur).** Estudiante de Matemáticas en Cambridge, finalista del Regional de Birmingham 2026 y clasificado para el Mundial 2026. Lo que cuentan las noticias es que **programó su propio código** (más análisis numérico que "IA" generativa): simula combates y calcula miles de resultados posibles, la probabilidad de sobrevivir a combinaciones de ataques (un doble ataque son 16x16 = 256 resultados de daño, y crece exponencialmente), usa recursión para escenarios de desgaste largos y con eso ajusta las estadísticas de sus Pokémon. (Las primeras versiones de RooBot traían una calculadora de línea de comandos con esa idea; se retiró en la v35 porque la app ya calcula daños, supervivencia y velocidades dentro de los ejercicios.)

**Pokémon Champions y sus regulaciones.** Desde mayo de 2026 Champions es la plataforma oficial de VGC. Reglas base: dobles, nivel 50 automático, cláusula de especie y de objeto, se llevan 6 y se eligen 4. Stat Points en vez de EVs/IVs: **66 SP en total, máximo 32 por estadística**, IVs fijos a 31 (1 SP ≈ 8 EVs). Una Mega por combate. Regulaciones: **M-A** (8 abr – 17 jun 2026), **M-B** (17 jun – 9 sep, la del Mundial 2026), **M-C** (9 sep – 2 dic 2026, añade Mega Absol Z, Mega Lucario Z y Mega Garchomp Z, Rillaboom y Baxcalibur, entre otros) y **M-D** (2 dic 2026 – 3 mar 2027: Heatran, Latias, Latios, Dondozo, Tatsugiri, los Regis, Flygon, Zangoose… con Mega de Heatran, Latias, Latios y Tatsugiri; objetos nuevos como Choice Band, Choice Specs, Assault Vest, Weakness Policy, Flame Orb y Toxic Orb). El parche de equilibrio del 2 de diciembre vale para todas las regulaciones: Rock Slide pasa a 95 % de precisión y 20 % de retroceso; Screech, Steel Wing, Metal Sound y Frost Breath, al 100 %; y cambian Flash Fire y Stalwart.

**Formatos en Showdown:** `gen9championsvgc2026regmd` (Bo1, OTS opcional) y `gen9championsvgc2026regmdbo3` (Bo3, OTS forzado), y los equivalentes de las regulaciones anteriores (`…regmc`, el que usaba mikumiku37). Cuando salga la siguiente regulación, usa `mantenimiento.bat` → **R** (ver «Cambiar de regulación» en la sección 9).

**Bots y Showdown.** La comunidad está debatiendo en serio el impacto de estos bots. Smogon exige registrar los bots que se conectan al servidor público, y en el código actual de Showdown un bot registrado sólo se empareja en ladder con jugadores que lo han permitido expresamente (opción desactivada por defecto). Este proyecto funciona sólo en tu PC: no se conecta a ningún servidor de Showdown y nunca entra en ladder. Úsalo para entrenar, no para jugar por ti en torneos.

---

## 2. Instalación (Windows)

Necesitas: **Node.js 22+** (nodejs.org), **Git** (git-scm.com) y **Python 3.10+** (python.org, marca "Add python to PATH").

```bat
instalar.bat
```

El instalador descarga el simulador de Showdown (fija la versión probada), lo compila (lo usa el motor de la app para simular) e instala numpy y pyyaml. No hace falta tener ningún servidor abierto: sólo `app.bat`.

En Linux/macOS: `./instalar.sh`.

### Mantenimiento

Todo el mantenimiento está en **`mantenimiento.bat`** (doble clic y eliges una opción). Cierra la app antes: usa todo el procesador.

| Opción | Qué hace | Cuándo |
|---|---|---|
| 1 · Rutina mensual | Importa los equipos nuevos de la hoja de VGCPastes (y lo que hayas pegado en `equipos_nuevos.txt`) y sus sprites, descarga repeticiones nuevas, actualiza el juez y lo mide frente al de siempre | 1 vez al mes (~1 h, internet) |
| 2 · Importar equipos | Equipos nuevos de la pestaña de la regulación en la hoja de VGCPastes, más los de `equipos_nuevos.txt` (enlaces de pokepast.es o export de Showdown) + sprites. Los que ya tienes no se repiten | Cada semana o tras cada torneo |
| 3 · Actualizar el juez | Repeticiones nuevas de 1500+ y nuevo aprendizaje (sólo se activa si mejora) | Si no haces la rutina |
| 4 · Comprobar el juez | Vuelve a aprender con lo guardado y mide los dos jueces con el banco fijo | Para comparar |
| 5 · Medir la app | Calibración con el banco fijo con hojas abiertas | Cuando quieras |
| 6 · Experimentos | Prueba ajustes del criterio (sección 5) | Cada 2-3 meses, de noche |
| 7 · Experiencia | Vuelve a aprender «lo que suelen jugar los fuertes» (sección 6) | Cada 2-3 meses |
| 8 · Acceso directo | Icono de RooBot en el escritorio | Una vez |
| 9 · Banco limpio | La primera vez aparta 100 partidas con hojas abiertas de 1500+ (en ladder casi nadie las abre: si no hay bastantes, de 1400+ o de 1300+, y te dice cuál usó) que nunca se usan para aprender; después mide siempre esas mismas. De ahí salen los casos de «Revisar la app» (sección 4) | Una vez, y después de cada cambio del juez (~40 min) |

Las opciones avanzadas siguen disponibles desde una consola: `python -m vgclab.calibrar --help` (y lo mismo con `importar`, `experimentos`, `experiencia` y `sprites`).

---

## 3. La app

```bat
app.bat
```

Se abre en tu navegador (http://127.0.0.1:8765, sólo accesible desde tu PC). Tu equipo se elige en «Mi equipo»; el rival es siempre un equipo del metajuego. Ves el combate con los sprites de Showdown y eliges la jugada como en Showdown: movimiento, objetivo, Mega o cambio para cada Pokémon. Al confirmar te da el veredicto, el valor de cada opción, lo que esperaba el rival y reproduce el turno en el registro con las barras de PS. Pasa el ratón por un Pokémon para ver su hoja. **Sin esperas** (v44): al abrir la app ya se prepara la primera posición, y se guardan hasta 4 preparadas a la vez (una por modo), así que pasar de un modo a otro no obliga a esperar. Al empezar la sesión de hoy se preparan las posiciones contra tu amenaza (siempre contra el mismo equipo durante el bloque) y, durante el team preview, la primera pregunta de velocidades; cada pregunta de velocidades prepara la siguiente mientras contestas. Lo que se prepara en segundo plano se aparta en cuanto esperas otra cosa. Mientras piensas tu jugada, la app ya va simulando la posición (y, en un final, las mejores jugadas hasta el final), así que al confirmar el veredicto sale casi al momento. Usa tantos procesos del motor como núcleos tenga tu PC menos uno (hasta 6). Opciones: `app.bat --workers 3` (fijar cuántos), `--puerto 8800`, `--rivales teams\md`. Los sprites se guardan en tu PC (`web\sprites`): la app los busca ahí y, si falta alguno y hay internet, lo baja de play.pokemonshowdown.com y lo guarda, así que la carpeta se llena sola. **Para usarla sin internet** (p. ej. en un torneo), ejecuta antes una vez `mantenimiento.bat` (opción 2) con conexión: descarga los de todos tus equipos (estáticos, animados y de espaldas), los tipos y las categorías (unos 20-40 MB). Vuelve a ejecutarlo cuando importes equipos nuevos: sólo baja lo que falta. Si alguno no existe (Megas nuevas de Champions) se usa el de la forma base.

**Los equipos** salen por secciones en «Mi equipo»: **Tus equipos** (sólo los que añades tú, con ★), **torneos y ladder** y **más equipos** de la regulación activa. Cada equipo se llama por sus dos Pokémon principales, las Megas («Charizard-Y + Regidrago»); si hay varios iguales se numeran («Froslass + Regieleki (3)»). Al pasar el ratón por un equipo ves su autor y, si lo hay, el torneo y el puesto. Los archivos no cambian de nombre (los registros los usan): los datos salen de `_equipos.json`, que se crea al importar de la hoja. Pulsar el logo de arriba a la izquierda te lleva a la portada.

**Añadir un equipo tuyo**: en «Mi equipo», pulsa **＋ Añadir por pokepaste** y pega el enlace de pokepast.es (o el equipo en texto de Showdown). Si no le pones nombre, se llama por sus Pokémon principales. La app lo adapta a Champions, lo valida para la regulación activa (si al paste le faltan los SP, los estima), lo guarda en `teams\` y lo deja elegido. Si no es válido te dice por qué. Hace falta internet para descargar el paste.

**Pantallas anchas** (1400 px o más, p. ej. 1920×1080): en las posiciones, el repaso y el team preview, el campo va a la izquierda y los movimientos (y luego el veredicto) a la derecha, para elegir sin desplazarte; el registro del turno queda debajo del campo. En Velocidades y daños, Mi equipo, Mi progreso y Tus partidas el contenido ocupa todo el ancho.

**El menú** (v52): **Inicio**; **Entrenamiento libre** (la sesión de hoy arriba y cuatro modos: **Posiciones**, **Team preview**, **Repasar errores** y **Velocidades y daños**); **Tu juego** (**Tus partidas**, **Mi equipo**, **Mi progreso**); **Ajustes** e **Información** (cómo funciona cada cosa, los veredictos y el rating). En pantallas estrechas o bajas (portátil pequeño, AYN Thor) el menú es una barra lateral sólo con iconos (al pasar el ratón sale el nombre). El número dorado junto a «Entrenamiento libre» son los errores para repasar hoy.

**Pokémon en los menús** (v53): cada botón grande lleva un Pokémon de HOME asomando por la derecha y fundido con él: Infernape (sesión de hoy) e Incineroar (tus partidas) en la portada; Mega-Rayquaza (sesión), Rillaboom (Posiciones), Milotic (Team preview), Gliscor (Repasar errores) y Regieleki (Velocidades y daños) en el entrenamiento libre; Ninetales de Alola en Información y Mega-Metagross en Ajustes. Están en `web\sprites\home\menu-*.png` (si falta alguno y hay internet, se baja solo).

**Portada con paneles** (v54): debajo de «Entrenar ahora» y «Tus partidas» hay cuatro paneles: tu semana (las últimas semanas día a día y tu racha), tu nivel (rating, curva y puntos por fase), tu equipo (sus Pokémon y lo que más le castiga) y tus últimos errores. Caben sin bajar en el PC, el portátil y la Thor; en pantallas pequeñas se ve lo justo.

**Fondo del combate** (v54): en Ajustes → Fondo del combate eliges entre 19 fondos oficiales y el dibujado de RooBot; por defecto, el Estadio del Alto Mando de los juegos de 3DS (los que usa Showdown: pradera, bosque, playa, ciudad, mar, cuevas, Pilar Celeste…). Se bajan la primera vez que los ves y se guardan en `web\sprites\fondos`.

**Minicambios** (v54): al pasar el ratón por un ataque sale el daño aproximado a cada rival en campo (de la tirada más baja a la más alta, sin críticos, y si puede dejarlo KO; está calculado con el set real del rival, así que en un torneo tendrías que estimarlo). En Ajustes, «Tamaño de letra» (normal, grande o muy grande) amplía toda la app y la recoloca para que siga cabiendo; en la Thor se limita un poco para que quepa. Más contraste en los textos grises, iconos de tipo algo más grandes, las páginas entran con un fundido corto (se quita con «Animaciones») y los campos se ven como un degradado suave de su color en el suelo. La barra de «Confirmar» se queda siempre a la vista aunque las jugadas no quepan.

**Ronda 2** (v54):
- **Otra vez**: tras fallar (o dudar) una posición, «↺ Otra vez» (o la tecla R) te deja repetirla. No cuenta para el rating, ni se registra, ni se guarda como error: ya has visto la solución.
- **Objeto y habilidad** bajo la barra de vida de cada Pokémon, con el icono oficial del objeto (la hoja de iconos de Showdown, que se baja sola a `web\sprites\misc`).
- **Medallas**: 42 logros con medallas de gimnasio (Kanto: ejercicios hechos; Johto: racha de días; Hoenn: rating; Sinnoh: aciertos por fase; Teselia: partidas analizadas, errores dominados y sesiones). Las imágenes están en `web\img\medallas` (no van en git). Al ganar una, sale un aviso abajo a la derecha.
- **Resumen de la semana**: la primera vez que abres la app cada semana, una tarjeta con la semana pasada frente a la anterior (ejercicios, días, aciertos, rating, lo mejor, lo que hay que mejorar y las medallas ganadas). También está en Medallas → «Resumen de la semana».
- **Plegar el menú**: el botón de abajo del menú lo deja sólo con iconos (se recuerda).
- **Atrás y adelante**: la flecha del navegador y los botones laterales del ratón te mueven entre las páginas de la app.

**Ronda 3** (v54):
- **Team preview**: al pasar el ratón por un Pokémon (tuyo o del rival), su hoja completa sale en el panel de la derecha: objeto con su icono, habilidad, naturaleza, los 4 ataques, las stats base (la que sube su naturaleza en rojo, la que baja en azul) y su Mega.
- **Puntos débiles** (Mi progreso): un anillo por tipo de decisión, de peor a mejor, con su % de aciertos, si mejora o empeora y la etiqueta «Punto débil» en el peor. Los que tienen menos de 10 situaciones salen apagados.
- **Tus partidas**: las 3 partidas de un Bo3 van en una fila con el marcador (2-1), los 6 del rival y un botón por partida (G/P, precisión y errores, y enlace a Showdown). Filtros: todas, victorias, derrotas o sin analizar, y buscar por Pokémon del rival. El equipo rival y quién ganó se sacan de cada repetición y se guardan en `logs\partidas_info.json` (se van rellenando solos). El cuadro para pegar enlaces se abre con «▸ O pega enlaces…».
- **Pantalla completa**: botón abajo del menú (o F11).

**v55** (lo que pediste el 10/12):
- **Iconos**: fuera los emojis. Iconos de trazo propios y, para darle tono Pokémon, los **iconos oficiales de objetos** de Showdown (Roca Calor para el sol, Semilla Hierba para el Campo de Hierba, Servicio Suite para Espacio Raro, Roca del Rey para «Recién salido»…) y los **iconos de menú oficiales** de cada Pokémon (hoja de Showdown, se baja sola a `web\sprites\misc`).
- **Icono junto a cada nombre de Pokémon** en tus errores, las explicaciones, el informe de partida y Mi equipo.
- **Informe de cada partida** (Tus partidas → «Informe»): los errores clave (turno, qué jugaste, qué era mejor y por qué), cómo jugaste cada fase y **lo que más te costó** con un consejo. En los Bo3, de las tres partidas juntas. Las analizadas antes de la v55 se pueden volver a analizar sólo para sacar el informe (sin repetir sus errores en el repaso).
- **Mi equipo** por pestañas (Equipo, Leads, Cuidado con, Velocidades, Mis notas), con sprites grandes; las velocidades, en una escala: tu marca dorada frente a la barra de mínimo a máximo de cada rival.
- **Velocidades y daños** como escena de combate: los dos Pokémon sobre tu fondo, el ataque con su tipo y una flecha de quién pega a quién, o «VEL» para las de velocidad; botones grandes numerados.
- **Medallas**: anillo de progreso y, al pasar el ratón, qué hay que hacer y cuánto te falta.
- **Puntos débiles** en 3 columnas (simétricos) y con un objeto oficial por tipo de decisión.
- **Combate**: objeto y habilidad en una sola línea discreta (la habilidad, al pasar el ratón).
- **Sin reloj de torneo** en toda la app.
- **Ajustes e Información**: Metagross-Mega y Ninetales de Alola grandes y fundidos con la cabecera, como en el resto.

**Posiciones** reúne lo que antes eran tres modos: decisiones críticas y, de vez en cuando, una de **tu punto débil** (🎯, 1 de cada 4 si ya hay datos) o **contra tus amenazas** (🛡, 1 de cada 4 si ya tienes la ficha). Lo ves en la etiqueta de abajo del campo.

**Todo cabe sin bajar** (v52): la portada, el entrenamiento libre, los ajustes, la información y el ejercicio se ajustan a la ventana (probado en 1920 × 1080, 1366 × 768 y el tamaño de la AYN Thor). En el ejercicio, el campo es tan grande como deja la altura, con las jugadas (y luego el análisis) a la derecha y el registro debajo; si algo no cabe, sólo ese panel se desplaza, nunca la página.

**La portada** (v52): el saludo y lo que toca hoy; dos botones (**Sesión de hoy** y **Tus partidas**, con cuántas nuevas hay); cuatro cifras (**rating** con su curva, **racha** de la semana, **punto débil** y **errores** por repasar) y una tira con **tu equipo** y lo que más le castiga.

**La sesión de hoy**: unos 15 minutos y sin elegir nada. La app monta los bloques sola: **tus errores pendientes** (hasta 4), **tu punto débil** (2 posiciones donde importa tu categoría más floja), **contra tus amenazas** (2 posiciones contra equipos que llevan la amenaza principal de tu ficha; sólo si ya tienes la ficha de tu equipo), **posiciones críticas** (las que no se pueden hacer de lo anterior pasan aquí), **un team preview completo** y **4 preguntas de velocidades y daños**. Los bloques van seguidos; una barra muestra el avance y al final tienes el informe (puntos por bloque, cambio de rating, fallos guardados), que queda en la portada (`logs\sesiones.csv`). La racha cuenta cualquier día con ejercicios, preguntas o sesiones guardadas en `logs`.

**RooBot, el profesor** (v37): el logo de la app aparece con un bocadillo. En la portada te dice qué toca hoy según tu punto débil; mientras eliges la jugada te deja una pregunta para pensar (¿qué hará el rival?, ¿quién se mueve primero?…), y tras el veredicto te comenta el resultado. El color del aro indica el tono: verde = buena, ámbar = discutible o casi, rojo = error, dorado = consejo, azul = piensa. Al terminar una sesión sin fallos, sale confeti.

**Posiciones**: todas son **decisiones críticas**, posiciones en las que equivocarse cuesta (ver más abajo). La fase (inicio, medio o final) la elige la app según dónde más cuesta equivocarse; ya no hay que elegirla. Mientras resuelves una, prepara la siguiente, así que «Nueva posición» sale al momento.

**Reloj de torneo**: se quitó en la v55.

**Antes de llamar «error» a una jugada, la mira dos turnos** (v47). El análisis normal mira un turno (todas tus jugadas contra todas las del rival, en varios mundos posibles). Si dice «error», la app lo comprueba mirando **dos turnos**: tu jugada y las 3 mejores, contra las respuestas del rival, y en cada caso el turno siguiente. Si la diferencia se reduce y deja de ser error, el veredicto es **«Dudosa»**: no cuenta como fallo, no va a «Repasar errores» y no mueve el rating. Las 3 mejores se calculan mientras piensas, así que sólo se espera tu jugada (unos segundos, y sólo cuando hay error). También se aplica al analizar tus partidas. Cómo se midió:
- En tu revisión de 52 jugadas de jugadores de 1500+ en las que diste la razón al jugador, los «errores» falsos bajaron de **15 a 10**, y la app mantuvo su acierto (1 de 3 casos en los que tenía razón). Repetir el cálculo de un turno con otras tiradas sólo los bajaba a 13: cuando la app discrepa de un buen jugador no es azar, sino que mirar un solo turno se queda corto.
- En 7 finales calculados hasta el último turno, el filtro quitó 3 marcas de error: 2 falsas y 1 verdadera. Es una muestra pequeña: se medirá mejor con más finales.

**El juez no cambia** (v47). Se probó a enseñarle con las 10.009 partidas guardadas (las de M-C también: usa rasgos generales, no especies) y con un modelo de árboles en vez del lineal. En 639 partidas de prueba de 1500+ acierta el ganador el 71 % igual que el actual (pérdida logarítmica 0,529 frente a 0,535): con estas señales está en su techo, así que no compensa complicarlo.

**Explicaciones cortas** (v46): tras cada ejercicio, el «Por qué» son como mucho 3 líneas: qué era lo mejor, qué cambia de verdad (quién cae y quién aguanta, con su porcentaje) y tus opciones de ganar con cada jugada. En un final calculado hasta el último turno es el % de victorias exacto; en el resto, «≈» porque lo estima el juez tras el turno. Todo lo demás (razones por Pokémon, partidas de ejemplo, la respuesta del rival que más castiga) está en «Ver detalle».

**El campo de combate** (v52): fondo dibujado en vectorial (nítido a cualquier tamaño). Los **campos** se ven en el suelo: Hierba (verde con brotes), Eléctrico (amarillo con chispas), Psíquico (rosa con ondas) y Niebla (neblina). Los rótulos del campo llevan icono, color y los turnos que quedan; los de los Pokémon (▲/▼ estadísticas, ✦ MEGA, estados, recién salido, protegió, prioridad) son píldoras de color, y los tipos salen como píldoras con su nombre en español.

**Animaciones del turno** (v49): los **ataques físicos** se ven con el Pokémon lanzándose hasta su objetivo, chocando y volviendo; en los **especiales** se carga de energía del color del tipo y dispara un proyectil grande con estela, en arco. Cada golpe estalla en el objetivo (destello, onda y chispas del color del tipo) y lo sacude; si es muy eficaz o crítico, el estallido es mayor y tiembla el campo. Los de **estado** sueltan un aura de anillos y **Protect** y compañía, un escudo grande. El daño sale en grande. Para que vayan fluidas (v51), sólo se animan movimiento y transparencia (lo hace la tarjeta gráfica) y, mientras ves el turno, lo que la app calcula en segundo plano se aparta. Se ven también en la pantalla de arriba del modo doble pantalla y, en pantallas estrechas (menos de 1400 px, donde el campo queda encima de los botones), al confirmar la app sube al campo para que veas el turno y después baja al análisis (v48).

**Animaciones aunque el sistema pida «reducir movimiento»** (v50): si en Windows está desactivado «Mostrar animaciones en Windows» (o en Android, activado «Quitar animaciones»), el navegador pide a las webs que no animen, y antes la app apagaba también las del combate (por eso no se veían). Ahora el combate se anima igual; el resto de la app sigue sin animaciones. Para quitarlas también del combate: Ajustes → «Animaciones del combate» → No.

**Ajustes** (v46, en la barra lateral): **sprites animados 3D** (los de Showdown, que se mueven pero se ven pixelados al ampliarlos) o **estáticos de HOME** (los de Pokémon HOME, nítidos y sin animación; los tuyos se ven de frente y en espejo). Se descargan del repositorio público de PokeAPI a `web\sprites\home` (`mantenimiento.bat` → 2 baja los de tus equipos; si falta alguno con internet, se baja solo). Si no hay de HOME para un Pokémon, sale el animado. Ahí están también tu usuario de Showdown y el enlace al estado de la app.

**Team preview completo** (v45): eliges tus 4 y los 2 primeros salen de lead. La nota mezcla el turno 1 de tu lead (40 %), las partidas simuladas de tus 4 (40 %) y cómo cubren a los que suele traer el rival (20 %). Cómo se calcula:
- Primero, una tanda de unas 32 partidas por cada grupo de 4, para cribar.
- Mientras piensas, las 3 mejores opciones se vuelven a simular con **4 tandas** y **cada una con su lead**.
- En cuanto eliges tus 4, aún sin confirmar, se simula tu selección igual, con tu lead.

Así la nota no depende de una tanda con suerte ni de un lead que no elegiste, y al confirmar sale al momento. El resultado dice qué porcentaje de partidas ganas tú y cuál gana la mejor selección. Las partidas se guardan por pareja del rival, así que en la partida 2 y 3 del Bo3 se usan bien aunque cambie su lead más probable.

**Sin esperar al team preview** (v45): mientras resuelves uno, la app ya calcula el siguiente en segundo plano (contra otro rival del metajuego), así que «Nuevo team preview» sale al momento. En la sesión de hoy, el team preview se calcula mientras haces los bloques anteriores. Sólo se espera la primera vez que entras en «Team preview» desde «Entrenamiento libre». Lo que se calcula en segundo plano se aparta en cuanto esperas otra cosa.

**Bo3 en el team preview** (v41): al acabar un team preview completo, «Partida 2 del Bo3 ▸» repite contra el mismo rival y te dice qué trajo y con qué lead abrió en la anterior (y luego la 3). Lo que trajo sale de su modelo; en la siguiente partida es más probable que repita (su lead anterior cuenta el doble), pero puede cambiar. Es una estimación, no un rival concreto.

**Pantalla de la posición** (v37): los botones de movimiento llevan el color y el icono de su tipo (los iconos están en `web\img\tipos`; no se suben a git, como los sprites: si faltan, se ve un dibujo sencillo). Sobre el campo se ve el clima (lluvia, sol, arena, nieve), el terreno (un brillo del color del campo) y el Espacio Raro. Con la pantalla ancha (p. ej. 1920 px) los dos Pokémon se eligen uno al lado del otro; en pantallas más estrechas, uno debajo del otro. El veredicto muestra tu jugada junto a la mejor, el «Por qué» y el botón **Siguiente** (o pulsa **Intro**). Nada más: las tablas de detalle se quitaron en la v42.

Tras cada decisión, el apartado **¿Por qué?** explica la jugada: cuál era la mejor, qué cambia en cada Pokémon (Mega, objetivo, Protect, cambio), qué pasa en el turno con tu jugada y con la mejor (KO, PS que quedan, ataques bloqueados o que no afectan) y qué respuesta del rival castiga más tu elección. Bajo el campo ves el banquillo de los dos equipos (en los leads, la hoja de 6 del rival).

**Team preview (elige leads)**: en el menú elige *Team preview*. Ves los 6 de cada lado y eliges tus 2 leads pulsando sobre ellos. Los leads del rival no son al azar: se estiman las parejas que más se usan, por sinergia (Fake Out + Viento Afín, clima + quien lo aprovecha, Espacio Raro + Pokémon lentos, redirección…) y por lo bien que encajan contra tu equipo. Mientras piensas, la app simula el primer turno de cada pareja tuya contra cada lead probable suyo. Al confirmar ves el ranking de tus 15 parejas posibles, los golpes graves (≥ 50 % de PS) que recibe cada una, los leads probables del rival y la explicación.

**Siempre como en un torneo**: del rival sólo conoces su hoja abierta (con su naturaleza, que en Champions sale como «Stat Alignment»): sus SP se estiman (con varias variantes) y los Pokémon que aún no ha sacado no se sabe si los trajo (se prueban distintas posibilidades). La reproducción del turno y el «¿Por qué?» usan su equipo real. (El interruptor «Realista» se quitó en la v36: siempre está activado.)

**📋 Mi equipo**: arriba eliges el equipo con el que entrenas (o añades uno por pokepaste); debajo, su ficha general (no contra un rival concreto). La primera vez se calcula midiendo tu equipo contra 12 equipos recientes del metajuego (medio minuto o un minuto); después se abre al momento (`logs\fichas`) y «↻ Recalcular» la rehace conservando tus notas. Trae: tu equipo (objeto, habilidad, naturaleza y movimientos), los **3 leads recomendados** (con quién va atrás y contra cuántos de esos equipos juegan bien el turno 1), **cuidado con**: los Pokémon frecuentes que pegan fuerte a varios de los tuyos, con tu mejor respuesta a cada uno (la sesión de hoy te pone posiciones contra el primero); las **velocidades** (las tuyas exactas y las de los Pokémon más usados, de mínimo a máximo) y **tus notas**, que se guardan solas. «🖨 Imprimir la ficha» la saca en blanco para papel.

**📄 Hoja de equipo para el torneo**: rellena la plantilla oficial de Play! Pokémon (*Pokémon Video Game Team List*, `web\plantillas\team-list.pdf`) con tu equipo y la descarga en PDF. La página 1 (para el staff) lleva también las stats de cada Pokémon a nivel 50; la página 2 (para los rivales), sin stats. Tus datos (nombre, nombre en el juego, Player ID, fecha de nacimiento, división…) se rellenan en «Datos para la hoja del torneo» y se quedan guardados en el navegador. La fecha de nacimiento va en el formato de la plantilla (mes / día / año). Revísala antes de imprimir: los nombres deben coincidir con los de tu Battle Team.

**Tu punto débil** (arriba en «Mi progreso» y en la portada): cada decisión que evalúa la app (ejercicios, repasos y turnos de tus partidas analizadas) se clasifica por lo que interviene: cuándo proteger, Fake Out, elegir objetivo (foco), momento de la Mega, cambiar o quedarse, control de velocidad, movimientos de apoyo, velocidad y prioridad, y elegir ataque. Cuenta como acierto si tu jugada era buena o coincidía con la mejor en esa parte. Ahí ves tu porcentaje por categoría (de peor a mejor, con tendencia); la sesión de hoy y «Punto débil», en el menú, entrenan la más floja. Una categoría sólo puede ser tu punto débil con **10 decisiones o más** (v44): con menos casi todo es ruido. Junto al porcentaje sale entre qué valores está de verdad (por ejemplo, 5 aciertos de 10 = 50 %, de verdad entre el 24 y el 76 %); el margen se estrecha a medida que entrenas. Se guarda en `logs\categorias.csv`.

**📼 Tus partidas** (en el menú): la primera vez escribe tu usuario de Showdown (o varios, separados por comas; se cambia en «Estado de la app y ajustes»). La app busca solas tus repeticiones **subidas** de la regulación activa (Showdown sólo deja buscar las que se suben con «Upload and share»; para que se suban solas al acabar cada partida puedes usar una extensión del navegador como Replaydex) y **«Analizar las nuevas»** las analiza de una en una mientras sigues entrenando (hasta 10 por vez). Cada una sale con su precisión, sus errores y si ganaste; los errores pasan a «Repasar errores» y cuentan para tu punto débil. Debajo puedes seguir analizando una repetición concreta: pega el enlace de una repetición (replay.pokemonshowdown.com/…), su log o el archivo .html descargado (también se puede arrastrar). La app reconstruye la posición al empezar cada turno y analiza lo que hiciste: precisión media de la partida, cada turno marcado como ✓ buena, ?! imprecisión o ✗ error, y el turno que más te costó. Pulsa un turno para ver la posición, el análisis y el «¿Por qué?», y «🎯 Practicar este turno» para jugarlo como ejercicio. Tu equipo se toma de «Mi equipo» (SP reales); si no coincide, de la hoja abierta de la repetición. Del rival se usa sólo lo que veías (modo realista). Si uno de tus Pokémon cayó antes de moverse, no se sabe qué eligió: se evalúa tu otra acción con la mejor opción posible para él (marcado «parcial»). Los errores pasan a «Repasar mis errores» y cada partida queda en `logs\partidas.csv`.

**Teclado** (para ir rápido; los atajos funcionan aunque no se muestren): `1`–`4` movimiento del Pokémon que toca, `Q`/`W` objetivo izquierdo/derecho, `A` aliado, `M` Mega, `5`–`8` cambio, `Intro` confirmar, `Retroceso` deshacer. En los team preview: `1`–`6` eliges en orden e `Intro` confirma. En el quiz: `1`–`5` y `Intro`.

**Enseñar al juez** (`mantenimiento.bat`, opción 3, con internet; o `python -m vgclab.calibrar --aprender --solo-guardadas` para usar sólo las ya descargadas): descarga repeticiones públicas de Champions (se guardan en `logs\calibracion\replays` y se suman cada vez), toma la posición de cada turno y quién ganó, y ajusta cómo valora la app una posición. El juez nuevo **parte del juez de siempre y sólo lo corrige donde los datos lo justifican**: z = a·(juez de siempre) + correcciones con 26 rasgos (vida, Pokémon vivos, cambios de stats, Viento Afín, Espacio Raro, Mega por usar, quién es más rápido y quién amenaza KO, y además atacante físico quemado, parálisis, sueño, veneno, pantallas útiles según los atacantes rivales, Banda Focus intacta, baya sin usar, Intimidate y Fake Out en el banquillo, redirección, clima/campo a favor, amenazas de KO desde el banquillo y la vida del más sano). Lo hace **por fase** (inicio, medio juego, final), con **signos obligatorios** (estar quemado nunca puede sumar) y eligiendo cuánto se fía de los datos por validación cruzada. Usa las partidas de 1500+ con peso 1 y también las de 1400 (½) y 1300 (¼) (`--rating-min-peso`); las posiciones del final de cada partida pesan más que las del principio. Los rasgos de cada repetición se guardan en `logs\calibracion\rasgos.json`, así que volver a aprender tarda poco. Las repeticiones del banco de prueba nunca se usan para aprender. Se valida con un 20 % de partidas de 1500+ que no usó y **sólo se activa si predice quién gana mejor que el juez de siempre**; si no, el juez aprendido que hubiera sigue activo (el anterior queda en `logs\calibracion\juez_anterior.json`). Queda en `engine\juez.json`; reinicia `app.bat` para usarlo. Para volver al de siempre, borra `engine\juez.json`. La prueba de verdad es `mantenimiento.bat`, opción 4: mide con el banco fijo el acuerdo de los dos jueces.

**Calibración** (`mantenimiento.bat`, opción 5): analiza cada decisión de los dos jugadores en repeticiones de jugadores fuertes y te dice en qué % la app las da por buenas, por tipo de decisión, con las mayores discrepancias enlazadas para revisarlas. No es para imitar a nadie: es el control de calidad del análisis. Por defecto usa un **banco de prueba fijo con hojas abiertas** (`logs\calibracion\banco_hoja.json`: las 30 repeticiones de más rating con las hojas de los dos jugadores, como en torneo), así que dos calibraciones con jueces distintos se pueden comparar de verdad. `python -m vgclab.calibrar --banco-ladder` usa el banco de ladder sin hojas (`banco.json`), `python -m vgclab.calibrar --juez manual` mide con el juez de siempre (la referencia), `--nuevas --replays 30` con repeticiones recientes, `--carpeta ...` con las de una carpeta, `--rehacer-banco` elige otro banco. Cada calibración guarda además el detalle de todas las decisiones (`calibracion_..._detalle.json`). El resumen sale en «Mi progreso» y el informe completo en `logs\calibracion\`. Tarda unos 10-20 min con 30 repeticiones.

**Decisiones críticas** (todas las de «Posiciones»): sólo posiciones en las que equivocarse cuesta. La app genera varias y se queda con una en la que la jugada que más tienta (la favorita a primera vista) pierde bastante, o en la que casi todo es claramente peor que la mejor; los finales ya decididos se descartan. Cada una lleva su **dificultad** (1000-2000).

**Decisiones 50/50**: cuando la estrategia óptima mezcla varias jugadas, el veredicto lo tiene en cuenta (una jugada que la estrategia óptima juega a menudo no cuenta como error). La matriz ya no se muestra (v42).

**Finales calculados hasta el final**: cuando a cada bando le quedan 2 Pokémon o menos, la app no se queda en el turno: juega la partida hasta que alguien gana (en cada turno los dos bandos eligen según el equilibrio de un mini-juego) y te dice **qué % de las veces ganas** con tu jugada y con la mejor, y la línea esperada turno a turno. Es automático en «Final» y en los turnos finales de «Analizar partida».

**Rating**: uno solo, que junta posiciones y team preview (la media de los dos, pesada por cuántas decisiones llevas de cada uno). Cada ejercicio nuevo (no los repasos) lo mueve, tipo Elo: sube más si aciertas uno difícil y baja más si fallas uno fácil. Sale en la barra lateral, en la portada y en Mi progreso (`logs\rating.json`).

**Mi progreso** (v42): arriba, si el juez aún no está aprendido o medido con partidas de la regulación activa, un aviso para ejecutar `mantenimiento.bat` → 1. Después tu punto débil (las 5 categorías más flojas, «Ver las 9» para el resto), la curva de tu rating y tus partidas analizadas. Al final, el enlace **⚙ Estado de la app y ajustes**: tu usuario de Showdown, la calibración, el juez aprendido (y de qué regulación son sus partidas), la experiencia, los experimentos y tu revisión de la app, con el botón para **revisar desacuerdos** (sección 4).

**Mi progreso por pestañas** (v57): ahora va en tres pestañas para que quepa sin bajar: **Puntos débiles** (los anillos de cada tipo de decisión), **Rating** (la curva ocupa todo el hueco; pasa el ratón para ver cada punto) y **Partidas analizadas**. Recuerda la última pestaña que abriste. «Estado de la app» está arriba a la derecha.

**Debilidades del rival** (v57): al pasar el ratón por un rival (en el campo, en su banquillo o en su hoja del team preview) sale a qué es débil (×4, ×2), qué resiste (½) y a qué es inmune (×0), contando habilidades como Levitate, Flash Fire o Thick Fat. Si aún puede megaevolucionar y la Mega cambia sus debilidades, también salen las de la Mega.

**Tamaño de los Pokémon** (v57): Ajustes → Sprites → «Pokémon en combate»: Normal, Grande o Muy grande. Los rivales crecen del todo; los tuyos (ya grandes, de espaldas) la mitad, y sus placas suben un poco para no taparles la cabeza.

**Consulta** (v58, en el menú, debajo de «Mi equipo»): dos pestañas.
- **Velocidades del meta**: los Pokémon de los equipos de la regulación ordenados por velocidad, con su naturaleza más usada y de 0 a 32 SP (barra gris), y los tuyos con su velocidad exacta (en dorado). Debajo salen también sus variantes, con una etiqueta y en cuántos de los que lo usan aparece: con Choice Scarf (si lo llevan dos equipos o más) y con habilidades que cambian la velocidad en combate (Liviano activado, Nado Rápido con lluvia, Clorofila con sol, Ímpetu Arena con arena, Quitanieves con nieve, Impulso tras +1…). Casillas para Viento Afín (tuyo o del rival) y Espacio Raro (entonces arriba salen los más lentos), «Los más usados» o «Todos» y un buscador.
- **Calculadora de daño**: eliges quién ataca y quién recibe (uno de tus 6, o cualquiera del meta escribiendo su nombre; del rival se usa su set más usado) y salen todos sus ataques a la vez: el % de vida que quitan, una barra con la raya del 50 % y si es KO seguro, KO posible, 2 golpes o más. Con un rival, el rango va de 0 a 32 SP en sus estadísticas de ataque o de defensa (no se ven en su hoja). Opciones: Mega, clima («Según habilidades» pone el que traigan, como Sequía o Nevada), −1 Ataque (Intimidación), Mano Amiga y «Un solo objetivo» (los ataques a los dos no se reducen al 75 %); el botón del centro cambia de lado. Arriba del resultado salen quién pega a quién y lo que está activo (clima, campo…); los ataques van de más a menos daño, con «más daño» en el mejor y, si el que recibe es tuyo, cuántos PS quita. Si lleva Focus Sash o tiene Sturdy, sale «Aguanta con 1 PS» en vez del KO (salvo ataques de varios golpes).

**Ayudas del team preview** (v58): mientras eliges, debajo de los botones salen **tus leads** de «Mi equipo» (si ya calculaste la ficha), con cuántos equipos del metajuego te dan un buen turno 1, y **la última vez** que elegiste contra ese mismo equipo o uno parecido (4 o más Pokémon iguales): qué llevaste, cuánto ganabas y cuál era la mejor. Cada opción tiene un botón **Usar** que te pone esa selección (luego puedes cambiarla). En los repasos de errores no salen, para no chivarte lo que elegiste.

**Consejo del día** (v58): en la portada, arriba a la derecha, un consejo sobre tu punto débil (cambia cada día) y el botón **Practicar**, que te pone posiciones en las que importa justo eso hasta que cambies de sección. Si aún no hay datos para saber tu punto débil, sale un consejo general.

**Sin internet** (v62). La app funciona entera sin conexión (entrenar, sesión de hoy, consulta, tus equipos, tu progreso, analizar partidas que ya tengas guardadas o abras desde un archivo, sincronizar PC ↔ Thor por la wifi de casa); las letras van con la app. Sólo necesitan internet: buscar tus partidas en Showdown y pegar enlaces de repeticiones, añadir equipos por pokepaste, actualizar los equipos de la regulación (`mantenimiento.bat`) y actualizar la app (`thor/actualizar.sh`). Las imágenes (Pokémon, fondos, iconos) se guardan la primera vez que se ven; para tenerlas todas de antemano, en **Ajustes → Partida → Preparar para jugar sin internet**: baja las de todos los equipos (tuyos y de la regulación), los fondos y los iconos. En la Thor, si ya está emparejada con el PC, primero copia del PC por la wifi las que le falten (también los Pokémon de los menús, los iconos de tipo y las medallas, que no se bajan de internet) y luego baja de internet el resto. Hazlo en el PC y después en la Thor, en casa, antes de salir.

**Combates al estilo de Champions** (v63). Las placas de vida llevan el sprite del Pokémon en un círculo, su símbolo ♂/♀, la barra con marcas cada 25 % y el porcentaje grande; debajo, siempre a la vista, el objeto que lleva (y en los tuyos los PS exactos). Los botones de ataque tienen el color del tipo, el icono, los PP y unas pastillas de eficacia contra cada rival (×2 verde, ×½ y ×¼ ámbar, ×0 gris; si el ataque cambia de tipo, por ejemplo Hyper Voice con Liquid Voice, cuenta el tipo nuevo). Cuando ya has elegido objetivo, sólo sale la de ese rival. Si un ataque no se puede usar, el botón dice por qué (sin PP, sólo el primer turno, atado por el objeto Choice). En el PC van en una columna; en el portátil y la Thor, en dos. Al pasar el ratón por un Pokémon sale su recuadro: PS, tipos, habilidad y objeto arriba; los cambios de estadísticas con triángulos ▲▼ y el multiplicador (×1,5, ×0,67…); y debajo lo de RooBot: velocidad (la tuya exacta, la del rival en rango según sus SP), avisos de Fake Out y Campo Psíquico, los ataques y a qué es débil (también si megaevoluciona). En la hoja del team preview y en **Mi equipo** (en el PC y el portátil; en el portátil los 6 van en una fila de tarjetas estrechas para que quepa todo), cada estadística lleva su valor, una barra naranja con los SP que tiene (de 32) y ▲▼ por la naturaleza; del rival, que no enseña sus SP, sale el rango de 0 a 32 SP con la barra rayada.

**Accesibilidad** (v61, Ajustes → Accesibilidad): tamaño de letra, animaciones y cinco opciones que se aplican al momento y se recuerdan:
- **Más contraste**: textos grises más claros y bordes más marcados.
- **Colores para daltónicos**: azul en vez de verde (bien, ganas, sube), amarillo para lo regular y naranja en vez de rojo (mal, baja, puede ser KO), también en las barras de PS.
- **Letra más legible**: Atkinson Hyperlegible (pensada para baja visión), con algo más de espacio entre letras y líneas.
- **Foco muy visible**: un borde dorado grueso en el botón en el que estás al moverte con el teclado o el mando.
- **Enlaces subrayados**: para distinguirlos sin depender del color.

**Un Pokémon en cada pantalla** (v60): las que tienen cabecera propia (Medallas, Consulta, Sincronizar y Fondo del combate) la llevan como Ajustes e Información, con su Pokémon a la derecha; las que tienen el título en la barra de arriba (Tus partidas, Mi equipo, Mi progreso, los modos de entrenamiento y la sesión) lo llevan junto al botón. Las imágenes son las de Pokémon HOME, guardadas en `web\sprites\home\menu-*.png`.

**Tras cada decisión**: el veredicto, tu jugada junto a la mejor, las 3 razones principales («Ver las N razones» para el resto) y «Siguiente».

**Team preview completo**: eliges tus **4** en orden (los 2 primeros de lead), como en un torneo. Mientras piensas, la app simula el turno 1 de cada lead y **partidas enteras** con cada una de tus 15 selecciones contra lo que suele traer el rival. Al confirmar: el veredicto (con el % de partidas que ganas), tu selección junto a la mejor y el «¿Por qué?» (dónde se pierde, qué cambiar y las amenazas que tu selección deja sin respuesta).

**Orden de acción** (en «Velocidades y daños»): 4 Pokémon en el campo con su movimiento, a veces con Espacio Raro, Viento Afín, Campo de Hierba o parálisis: ¿quién actúa primero? Se resuelve con el simulador (prioridad, habilidades como Prankster, velocidad), con el rango de SP del rival.

**⚡ Velocidades y daños** (en la sesión de hoy y en el menú): preguntas rápidas en las que siempre está uno de tus Pokémon, contra equipos del metajuego elegidos según lo usados que son sus Pokémon (lo que más vas a ver sale más). Como en un torneo, del rival ves su hoja abierta (con naturaleza) pero no sus SP, así que las respuestas tienen en cuenta todo su rango: «¿quién se mueve antes?» (tú siempre / él siempre / depende de sus SP, a veces con Viento Afín, Espacio Raro o −1 Vel) y «¿te deja KO?» (KO seguro / puede / no). La explicación da los números exactos, a partir de cuántos SP cambia el resultado y lo que lleva ese equipo concreto. Teclas 1-2-3 para responder y Enter para seguir. Las falladas vuelven en 1, 3 y 7 días (`logs\velocidades_repaso.json`).


**Repasar mis errores**: cada ejercicio que fallas (veredicto «Aceptable» o «Error») se guarda solo en `logs\repaso.json`. Entran en la sesión de hoy (hasta 4) y están en el menú, «Repasar errores»: te vuelve a plantear la posición o el team preview sin decirte qué elegiste; al confirmar te recuerda tu elección anterior. Repetición espaciada: si aciertas vuelve a los 3, 7 y 21 días y después se da por dominado; si fallas, vuelve al día siguiente.

---

### AYN Thor: una pantalla, con mando (v55)

El modo doble pantalla se quitó en la v55 (daba problemas). En la Thor se usa la app normal en la pantalla de arriba: en el combate la barra de la sesión pasa a ser una píldora dentro de la barra superior, para que quepan el campo y los movimientos. Con el **mando**: cruceta o joystick izquierdo para moverte entre botones, **A** pulsa, **B** vuelve atrás (o cierra un recuadro), **L/R** cambian de sección, **Start** abre la sesión de hoy y **Select** pliega el menú; el joystick derecho desplaza las listas. En el PC sirven las flechas, Intro y Esc. Si A y B van al revés (botones al estilo Nintendo), cámbialo en Ajustes → «Mando: cambiar A y B».

### Sincronizar PC ↔ Thor (v55)

Por la wifi de casa, sin internet ni cuentas. En el **PC**: Ajustes → Sincronizar PC ↔ Thor → activa **Recibir de la Thor** (la primera vez, Windows pregunta si Python puede usar la red: acepta en redes privadas). Verás la IP del PC y un **código de 6 cifras**. En la **Thor**: el mismo sitio → **Buscar en la wifi** (o escribe la IP del PC), pon el código y **Sincronizar ahora**. Desde entonces la Thor se sincroniza sola al abrir la app y cada 10 minutos si el PC está encendido con RooBot abierto.

Se juntan los ejercicios, el rating (se recalcula con los ejercicios de los dos, en orden de fecha), los errores para repasar (si dominas uno en un sitio, desaparece en los dos), velocidades, sesiones, partidas analizadas e informes, partidas privadas, medallas, tus notas de las fichas y tus equipos. Cada uno conserva sus ajustes (sprites, letra, fondo…). El puerto de la wifi (8766) sólo atiende la sincronización y sólo con el código; tras 8 códigos malos seguidos deja de atender a ese equipo 5 minutos.

## 4. Revisar la app (tú juzgas)

«Revisar la app» (en «Mi progreso → Estado de la app») te enseña, de una en una, las jugadas de jugadores de 1500+ que la app marcó como **error** en la última medida del **banco limpio** (`mantenimiento.bat`, opción 9), en orden al azar; si aún no lo has creado o ya no quedan casos, salen los del banco con hojas abiertas, empezando por los de mayor pérdida. Ves la posición, lo que jugó, lo que prefiere la app y su explicación, y decides: **el jugador**, **la app**, **las dos valen** o **no lo sé** (con una nota opcional). Se guarda en `logs\revision.csv`. «Mi progreso» muestra cuántas veces tenía razón la app cuando dijo «error», por tipo de decisión, y una estimación de su precisión real. Además de medir la app, es un entrenamiento de primer nivel: posiciones difíciles de jugadores fuertes, analizadas.

**Lo que cambió con tu revisión (v33).** En los primeros 55 desacuerdos, la app sólo tenía razón 3 veces; cuando el jugador hizo una jugada de plan (proteger, cambiar, estado, preparar, control de velocidad) en una ranura donde la app prefería atacar, acertó 1 de 28. Por eso ahora, en ese caso, el veredicto es **«Discutible: jugada de plan que el cálculo de un turno infravalora»** en vez de «Error»: no baja tu rating, no va a «Repasar mis errores» y cuenta como acierto en «Mi punto débil». Si la app prefería otra jugada de plan, o las dos son ataques, el veredicto sigue igual.

**La prueba con tu revisión.** `python -m vgclab.calibrar --prueba-revision` (también al final de las opciones 1 y 4 de `mantenimiento.bat`, y dentro de los experimentos) vuelve a analizar todas las decisiones que juzgaste y cuenta los **errores falsos** (le diste la razón al jugador o a los dos y la app aún dice «Error») y los **aciertos** que mantiene (le diste la razón a la app). Un experimento que suba los errores falsos o pierda aciertos se descarta aunque mejore el acuerdo. El resultado sale en «Mi progreso → Estado de la app».

**Examen, ajuste y octubre (v34).** La regla «Discutible» se diseñó mirando los 55 casos de octubre, así que su cifra de errores falsos es optimista. Para tener una cifra honrada, los casos nuevos salen del banco limpio y se reparten en dos mitades fijas, por pareja de jugadores (una serie al mejor de tres cae entera en la misma):

- **Examen**: sólo se cuenta. Nunca se mira para diseñar o elegir reglas, y los experimentos no la usan para decidir. Es la cifra que vale.
- **Ajuste**: los casos que sí se pueden estudiar para mejorar el criterio.
- **Octubre**: las revisiones anteriores al banco limpio (orientativa).

Lo que revisas cuenta al momento en «Mi progreso → Estado de la app»; la prueba completa (rutina mensual, opción 4 y experimentos) vuelve a analizar todos los casos con el criterio de ese día. El reparto y las cuentas están en `vgclab/revision.py`.

**Mis dudas (v64).** Tras cada ejercicio, el botón **«No me convence»** guarda la posición, tu jugada, la de la app y su veredicto (`logs\dudas.json`, también se sincroniza con la Thor). En «Revisar la app» salen primero tus dudas (pestaña **Mis dudas**; la otra, **Jugadores 1500+**, son los desacuerdos de siempre) y en Entrenamiento libre aparece un aviso cuando tienes alguna. Cada duda se vuelve a analizar **más a fondo**: el doble de sets posibles del rival y de tiradas, y las 4 mejores jugadas (más la tuya) mirando dos turnos; tarda más que un ejercicio normal (en el equipo de pruebas de 2 núcleos, entre 13 y 50 s). Ves lo que dijo la app entonces, lo que dice a un turno y lo que dice a dos, y decides: **Yo**, **La app**, **Las dos valen** o **No lo sé**. Si te das la razón (o valen las dos), el fallo sale de «Repasar errores»; el rating no cambia. Tus dudas juzgadas sirven para medir cualquier cambio futuro de la lógica.

**Lo que se midió en la v64** (con tus 55 revisiones, mismas semillas en las dos versiones):
- Mirar a dos turnos también la 4.ª mejor jugada y las 2 mejores jugadas de plan (en vez de sólo las 3 mejores): **ningún caso cambió** (errores falsos 10 de 52 y aciertos 1 de 3 en las dos), y tarda un 18 % más. No se activa (`ROOBOT_2T=4p` para probarlo).
- Analizar la siguiente posición antes de abrirla: en un equipo de 2 núcleos la espera al confirmar **subió** (mediana de 0,3 s a 5–7 s) porque compite con tu corrección. Se descartó; la app ya deja lista la posición mientras piensas (unos 13 s en el PC; tú piensas una media de 29 s).
- **Team preview con dos Megas.** La tabla de «quién gana a quién» (de ella salen el 20 % de la nota de cada selección, el orden de tus 4 y los leads que se esperan del rival) ponía en forma Mega a todos los que llevan piedra a la vez. Ahora, si una selección lleva dos piedras, se prueba cada opción (una en Mega y la otra en su forma normal) y vale la mejor, como en la partida; lo mismo para el rival. En el resto (turno 1 y partidas simuladas) ya era correcto: sólo uno megaevoluciona. Con Froslass + Latios contra 171 equipos de M-D el cambio casi no mueve nada (Latios y Froslass ganan muchos duelos también sin Mega), y con el cálculo completo en 11 rivales la mejor selección lleva a los dos en 4: su ventaja sale de las partidas simuladas, así que llevar a los dos puede ser de verdad lo mejor.
- Los 10 errores falsos que quedan casi nunca son jugadas de plan: son **a qué rival atacar** o **qué ataque usar**. Ahí la app falla por cómo supone que jugará el rival (a quién protegerá o cambiará), no por mirar pocos turnos. Es lo siguiente a mejorar, y se medirá con casos nuevos (banco limpio de M-D y tus dudas), no con estos 55, para no ajustar la regla a los mismos casos.

**El riesgo de tu jugada (v65).** Además de cuánto vale tu jugada de media, la app mira **qué te pasa si el rival te lee**. Entre las jugadas que no pierden mucho valor (menos de 0,20, unos 10 puntos de opciones de ganar), busca la más segura: la que tiene el peor caso menos malo. Para el peor caso sólo cuenta las respuestas que el rival hace **al menos 1 de cada 5 veces**, no cualquiera. Si tu jugada arriesga al menos 5 puntos de opciones de ganar más que la segura, el veredicto es **«Correcta, pero arriesgada»**, la «mejor jugada» que se muestra es la segura y debajo sale el recuadro **Peor caso**: qué hace el rival y quién cae con tu jugada y con la segura. **Es sólo un aviso: tu nota no baja por arriesgar.** Sale en los ejercicios, en «Analizar partida», en «Revisar la app» y en «Mis dudas». Para apagarlo: `ROOBOT_SIN_RIESGO=1`.

**Por qué no hay «fallo por riesgo»** (medido en la v65 con 100 partidas reales de M-D de 1300+, 1.637 jugadas):
- Con el peor caso de **todas** las respuestas, el aviso fuerte de riesgo lo tenía **más a menudo el que ganaba** (en 46 partidas, frente a 19 al revés): los buenos jugadores toman riesgos calculados. Contando sólo las respuestas probables, el riesgo **no distingue** al que gana del que pierde (ni a favor ni en contra), así que no se usa para poner nota.
- Los errores por valor de siempre tampoco distinguen al que pierde en esta prueba (17 partidas frente a 18): mirar jugada a jugada quién ganó es una prueba débil, y esto es una pista, no una sentencia.
- Con tus 55 revisiones, poner nota por riesgo subía los errores falsos de 10 a 14 de 52. Como aviso no cambia ninguno.
- Con esta medida, en partidas de jugadores fuertes sale «arriesgada» en 1 de cada 6 jugadas.

**Team preview: nota en victorias reales y agujeros (v66).** Se midió con 659 partidas reales con las hojas abiertas qué parte de la nota predice quién gana (de cada 100 partidas, cuántas acierta; al azar serían 50, y el margen de error es de unas ±4):

| Medida | Acierta |
|---|---|
| Partidas simuladas | 55 |
| Turno 1 (antes, el 40 % de la nota) | 52 |
| Cobertura 1 contra 1 (antes, el 20 %) | 54 |
| Rivales a los que ninguno de tus 4 gana | 52 |
| Rivales que pueden con 2 o 3 de tus 4 | 51 |
| Rivales más rápidos que 3 de tus 4 | 53 |

Por eso, desde la v66:
- **La nota sale de las partidas simuladas, pasada a victorias reales**: cada 7 puntos de victorias simuladas son más o menos 1 real. Si pierdes menos de 2 victorias reales de cada 100 frente a la mejor, la selección es **correcta**; de 2 a 4, **aceptable**; 4 o más, **mejorable**. El turno 1 sólo desempata qué lead llevar con los mismos 4. Con tu registro, «mejorable» baja de un 73 % a cerca de un 45 % (aproximado, con 11 team previews).
- **Agujeros, para pensar y sin nota**: debajo del veredicto, los rivales que suelen venir (1 de cada 5 veces o más) a los que nadie de tus 4 gana 1 contra 1, los que pueden con 3 de tus 4 y los que son más rápidos que 3 de tus 4 (con una sola Mega). Si la recomendada es otra selección, salen también los suyos.
- **Recomendada**: entre las selecciones a menos de 2 victorias reales de la mejor, la que menos agujeros deja.

**Lo que trae el rival, aprendido de partidas reales (v67).** Toda la nota del team preview se calcula contra los leads y los 4 que la app espera del rival. Hasta la v66 los adivinaba con una fórmula escrita a mano (encaje contra tu equipo, sinergia y apoyo) que acertaba muy poco. Ahora usa lo que hacen los jugadores de verdad: cuánto sale cada Pokémon de lead, cuánto lo traen y qué parejas abren juntas, contado de las repeticiones guardadas en tu PC (más de 10.000; la regulación actual cuenta el triple). La fórmula de antes sólo aporta un poco el encaje contra tu equipo. Medido en 659 partidas que no se usaron para aprender (de cada 100):

| | Al azar | Antes | Ahora |
|---|---|---|---|
| Acierta su lead a la primera | 7 | 10 | 25 |
| Su lead está entre los 3 que más espera | 20 | ~30 | 50 |
| De sus 4, cuántos acierta | 2,7 | 2,8 | 3,0 |
| Acierta los 4 exactos | 7 | 12 | 19 |

Además, sus porcentajes ahora son honestos: cuando dice que un lead sale el 20–40 % de las veces, sale el 29 %, y cuando dice 40–60 %, el 51 % (antes, cuando decía 60–80 %, salía el 7 %). Las frecuencias se recalculan solas con la opción 3 del mantenimiento y con la rutina mensual (`python -m vgclab.uso_rival` a mano), y la opción G las sube a GitHub con lo demás.

## 5. Experimentos automáticos

`mantenimiento.bat`, opción 6 (déjalo de noche: tarda varias horas) prueba variantes del criterio de la app —cuánto vale dormir o paralizar al rival, subir stats, la vida que queda, Viento Afín, las pantallas— y **sólo se queda con las que mejoran el acuerdo con jugadores de 1500+ en los dos bancos de prueba** (primero el de hojas abiertas, jugada a jugada frente a la versión actual; luego se confirma con el de ladder, que son partidas distintas). Si varias mejoran, prueba también su combinación. Lo que pasa las dos pruebas se guarda en `engine\parametros.json` (la app lo usa al arrancar; bórralo para volver a lo de antes), el juez aprendido vuelve a aprender con la nueva valoración y se hace una calibración final. El informe queda en `logs\calibracion\experimentos\` y el resumen en «Mi progreso». `python -m vgclab.experimentos --solo dormir,vida` prueba sólo esas variantes.

## 6. Experiencia (aprendida de miles de decisiones)

`mantenimiento.bat`, opción 7 (una hora u hora y media; sin internet) aprende de las decisiones de jugadores de 1300+ que tienes guardadas (unas 40.000) **qué tipo de jugada suelen elegir los jugadores fuertes en cada situación**: atacar, proteger, cambiar, Fake Out, preparar, poner estados… según el daño que hacen, el peligro que corre cada Pokémon, cómo le va al que entra si cambias, etc. Después analiza 160 partidas apartadas (los dos bancos de prueba y un banco de evaluación de 100 partidas que nunca se usa para aprender) y prueba cuánto peso darle al combinarla con el cálculo. Mide dos cosas: el acuerdo con jugadores de 1500+ en cada banco y **si los errores que detecta la app predicen quién pierde la partida** (esto no depende de que el jugador acierte). Sólo se activa si mejora el acuerdo en todos los bancos sin empeorar la predicción del resultado. En cualquier caso, cada análisis muestra «Lo que suelen jugar los jugadores fuertes aquí». El modelo queda en `engine\experiencia.json`, el informe en `logs\calibracion\experiencia\` y el resumen en «Mi progreso».

## 7. Juez aprendido de repeticiones

(Sustituye al antiguo kit de red neuronal, que se retiró porque se estancó y la app no lo usaba.) El análisis valora cada posición con un «juez»: cuánto vale la vida que queda, los cambios de stats, el control de velocidad, la Mega por usar… `mantenimiento.bat` (opciones 1 y 3) puede ajustar esos pesos con repeticiones reales para que la valoración prediga mejor quién gana; ver el apartado de calibración.

**Sets que no se ven (uso real).** Cuando falta información de un set (repeticiones sin hoja abierta, hojas abiertas sin SP), la app lo completa con el **set real más parecido** de los equipos de la carpeta `teams` (los tuyos y los importados de torneos): habilidad (Pixilate, Intimidate…), objeto (incluida la piedra Mega), movimientos que faltan, SP y naturaleza. Lo que se ha visto en el combate manda (movimientos usados, objeto revelado, habilidades que salen en el registro). Cuantos más equipos importes, mejor adivina. Tu propio set exacto nunca cuenta como «uso» para adivinarte a ti.

---

## 8. Estructura

```
engine/            Motor Node sobre el simulador de Showdown
  sim.js           carga de Showdown, sets, estimación de SP del rival
  damage.js        16 tiradas exactas, críticos, multigolpe, barrido de SP
  inject.js        reconstruye una posición real a mitad de combate (incluido Commander)
  search.js        prior heurístico, top-K, simulación de celdas, juez, regret matching
  teampreview.js   4 de 6 + leads
  encode.js        acciones legales por ranura (máscaras)
  coach.js quiz.js replay.js positions.js policy.js   team preview y fichas, quiz, repeticiones, posiciones, experiencia
  engine.js        protocolo JSON por líneas con Python
vgclab/            Python
  app.py           la app de entrenamiento (servidor web local)
  veredicto.py     la regla del veredicto (buena / aceptable / error / discutible), en un solo sitio
  explicar.py      el «¿Por qué?» de cada decisión
  calibrar.py experimentos.py experiencia.py revision.py   calibración y mejora del criterio
  solver.py        resolución de la matriz de cada turno (juego simultáneo)
  engine_client.py procesos del motor Node y reparto del trabajo entre ellos
  consejos.py logros.py   consejos por tipo de decisión (y consejo del día), medallas y resumen de la semana
  sincronizar.py   sincronizar el progreso PC ↔ Thor por la wifi de casa
  regulacion.py importar.py nombres.py sprites.py rutas.py   regulación, importar equipos, nombres legibles, sprites, rutas
web/               index.html (estructura), js/01-base.js … 12-consulta.js (la lógica, por partes y en orden), app.css (estilo),
                   fonts/ (letras incluidas, para funcionar sin internet), especies.json e iconos.json (datos de la interfaz),
                   plantillas/team-list.pdf (hoja de equipo oficial), vendor/pdf-lib.min.js (para rellenarla; licencia MIT)
teams/             tus equipos (en la raíz) y los rivales de cada regulación (teams/md…); _equipos.json: sus nombres legibles
thor/              scripts para la AYN Thor (Termux)
tests/             pruebas (python -m pytest; node --test tests/js; la de la interfaz en el navegador, con RB_UI=1)
```

---

## 9. Problemas frecuentes

- **"No encuentro Showdown compilado"**: ejecuta `instalar.bat` (o define `VGCLAB_SHOWDOWN` con la ruta de tu Showdown).
- **La app dice que es una versión antigua**: cierra todas las ventanas negras de `app.bat` y vuelve a abrirlo.
- **Va lento o el PC se calienta**: `app.bat --workers 3` para fijar cuántos procesos del motor usa (por defecto, núcleos − 1, hasta 6).
- **Nueva regulación (M-D…)**: `mantenimiento.bat` → **R**. Ver «Cambiar de regulación» justo debajo.

### Cambiar de regulación

La regulación activa está en `regulacion.json` (formato Bo1 y Bo3 de Showdown, carpeta de equipos rivales y versión de Showdown probada). Todo el programa la lee de ahí: la app, el motor, el importador, la calibración y los instaladores.

**Cuando salga una regulación nueva:** `mantenimiento.bat` → **R**. Actualiza Showdown, te enseña los formatos de Champions que conoce, registra la nueva (por ejemplo id `md`, formato `gen9championsvgc2026regmd`), crea `teams\md` y te pide sus equipos. Si el formato aún no aparece, Showdown todavía no lo tiene: vuelve en unos días.

Qué pasa con cada cosa:

| | |
|---|---|
| Pokémon, movimientos, objetos y Megas nuevos | Salen de Showdown: con actualizarlo basta. |
| Equipos rivales | Cada regulación tiene su carpeta (`teams\md`…). La app sólo enseña los de la activa, más los tuyos de `teams\`. Se importan de la hoja de VGCPastes; en M-D, de momento todos (pestaña «Champions M-D»), porque al empezar la regulación aún no hay pestaña de resultados. Los de M-C se quitaron al pasar a M-D (siguen en el historial de git). |
| Repeticiones | Se guardan todas juntas, pero cada regulación sólo usa las de sus formatos (el formato va en el nombre). |
| Bancos de prueba y última calibración | Uno por regulación (`banco_hoja_md.json`…). M-C conserva los nombres de siempre. |
| Juez y experiencia | Usan rasgos generales, no especies, así que sirven de una regulación a otra. Al cambiar se guarda una copia en `logs\regulaciones\<id>`; reentrénalos con la rutina mensual cuando haya repeticiones nuevas. |
| Tu progreso (repaso, rating) | No se toca. Los errores para repasar y las preguntas de velocidades falladas guardan su regulación (v44): sólo salen los de la activa. Los antiguos, sin regulación, se reconocen por la carpeta de sus equipos (`teams\mc\…`). |

Al principio de una regulación casi no hay repeticiones de 1500+: espera 2-3 semanas antes de la opción 1 (rutina mensual) y la 9 (banco limpio).

**Volver a una regulación anterior:** `python -m vgclab.regulacion --usar mc`. Funciona mientras el Showdown instalado siga conociendo ese formato; Showdown retira los formatos antiguos con el tiempo.

**De dónde salen los equipos:** cada regulación guarda en `regulacion.json` una hoja pública de Google y el nombre de su pestaña (por defecto el [VGCPastes Repository](https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw/edit); en M-D, la pestaña «Champions M-D»; cuando exista, la de «Featured Teams» trae sólo equipos con resultados en torneos). La opción 2 descarga el libro, busca la pestaña por su nombre (no hace falta el gid) e importa los equipos nuevos. Para usar todos los equipos de la regulación, con resultados o sin ellos: `python -m vgclab.regulacion --pestana "Champions M-D"`. Para otra hoja: `--hoja "<enlace>"`.

**De dónde salen las repeticiones:** del buscador de repeticiones públicas de Pokémon Showdown, filtrando por los formatos de la regulación activa. Al cambiar de regulación no hay que tocar nada: las opciones 1 y 3 ya buscan las del formato nuevo.

**Ver la regulación activa:** `python -m vgclab.regulacion` (o la cabecera de `mantenimiento.bat`).

## 10. Uso responsable

Usa la app para practicar y analizar. No la uses para que juegue por ti en ladder ni en torneos (online o presenciales): va contra las normas, y la comunidad está precisamente intentando proteger esos espacios.
