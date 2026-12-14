# «Mi equipo» v71 y resumen semanal

Fecha: 2026-12-14 · Estado: hecho (pedido del usuario; elecciones: perfiles completos, tabla de amenazas, 6 leads).

- **Resumen semanal**: el texto de «Lo mejor» y «A mejorar» ya no se parte en columnas ni deja un espacio antes de la
  coma; «Tu semana · 7 dic – 13 dic» sin mayúsculas raras; sin semana anterior no sale la flecha ▲; Escape se suelta al
  cerrar.
- **Portadas**: al entrar en «Mi equipo», una portada por equipo tuyo con los sprites (HOME) de los 2 del nombre (con su
  Mega si llevan la piedra), sus colores de tipo, sus 6 iconos y «Entrenas con este». Elegir una abre su ficha; el botón
  de arriba pasa de «Ver la ficha» a «Mis equipos». En la ficha ya no sale el desplegable del equipo.
- **Quitar equipo**: papelera en la portada → confirmación → el equipo y su ficha (con tus notas) se mueven a
  `_a_borrar/equipos` (nada se borra). Se apunta en `sync_borrados.json` para que no vuelva al sincronizar con la Thor.
- **Hoja del torneo**: perfiles completos con nombre (nuevo, duplicar, quitar), en `logs/jugadores.json` (antes sólo en
  el navegador; se migran solos) y sincronizados. El panel se abre encima de la ficha. Fuera «Imprimir».
- **Leads**: los 6 mejores, cada uno con por qué (herramientas: Fake Out, Viento Afín, Intimidación…; cuántos Pokémon de
  lead rivales deja KO y a cuántos supera en velocidad; aviso si muchos le dejan KO) y contra qué Pokémon de lead rivales
  sale mejor y peor (media del turno 1 simulado).
- **Cuidado con**: tabla de hasta 8 amenazas × tus 6 con el daño de su mejor ataque (KO / más de la mitad / aguanta) y tu
  mejor respuesta.
- **Velocidades**: las mismas que «Consulta» (más usados/todos, Viento Afín tuyo/rival, Espacio Raro, buscar, variantes)
  y nuevas filas «con su Viento Afín» para quien lo lleva (también en Consulta).
- Las fichas de antes se rehacen solas al abrirlas (conservan las notas).
- De paso: la barra de velocidad `.rg` chocaba con el recuadro de riesgo `.rg` (v65) y salía gruesa y desplazada; y
  «Velocidades y daños» se pasaba unos px en la Thor.

Segunda tanda (mismo día):
- Portadas más visuales (dos colores en diagonal, brillo, tipos de marca de agua, suelo) y ☆ predeterminado
  (`ajustes.json → equipoPred`, manda al abrir la app).
- Velocidades: «Viento Afín» a secas y sin la etiqueta MEGA (el nombre y el icono ya lo dicen).
- Cuidado con: cada casilla se pulsa y explica el porqué (ataque, tipo, potencia, rango de daño con su set más usado,
  precisión si es menor de 100). Debajo, «Buscar un Pokémon concreto» (`/api/ficha/amenaza`).
  Ejemplo pedido por el usuario: el KO de Raichu a Primarina es el Zap Cannon de Raichu-Mega-Y (eléctrico, ×2):
  102–143 % → KO, pero acierta 1 de cada 2.
- Leads: «Bueno/Flojea contra» por duelos de la pareja con los Pokémon que se usan en el 5 % de los equipos o más
  (hasta 6, sólo iconos). Ficha v72 (se rehace sola).
- Añadir equipo: pegar uno o elegir entre los descargados, agrupados por su pareja de Megas y filtrables por Pokémon.
- Equipo: «Copiar para Showdown».
- Cuidado con (ficha v73; v74: bajo cada KO, el ataque y su rango de daño): las casillas salen del set más usado de cada amenaza, de 0 a 32 SP (como al pulsar o
  buscar): «KO» = KO seguro, «KO?» = puede serlo, si no, lo máximo que quita. Antes salía el set más fuerte de los 12
  equipos medidos y a un Pokémon frágil (Raichu: 60 PS, 55 Def, 80 DefE; su Mega Y no mejora defensas) casi todo le
  salía KO.
- Hoja del rival (team preview y posiciones): los rangos de sus stats («195–227») salían en cajas montadas unas sobre
  otras porque usaban la clase .rg del recuadro de riesgo de la v65. Ese estilo ahora sólo aplica a div.rg.
- Team preview: fuera el botón «Partida 2 y 3 del Bo3».
- Posiciones: el objeto de cada Pokémon se ve (su icono no cargaba y la letra era diminuta); los PS exactos pasan abajo si no caben.
