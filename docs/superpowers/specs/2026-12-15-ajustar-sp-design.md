# v74 · Ajustar SP al meta

Fecha: 2026-12-15 · Pedido por el usuario: «pasado el pokepaste, añadir la mejor combinación de SP's según el meta
actual». El creador de equipos queda fuera (lo descartó: «pues solo lo de ajustar sp»).

## Para qué

Que los SP de un equipo estén pensados contra lo que de verdad se juega ahora, sin hacer cálculos a mano, y que la app
diga **por qué** cada reparto: qué gana y qué pierde frente a los SP que traía.

## Qué verá el usuario

- En **Mi equipo → Añadir equipo**, al pegar un paste: botón **«Ajustar SP al meta»** antes de guardar.
- En la **ficha** de un equipo suyo: el mismo botón, junto a «Copiar para Showdown».
- Se abre un panel con los 6 Pokémon. Por cada uno:
  - SP actuales y propuestos, en barras (PS, Ataque, Defensa, At. Esp., Def. Esp., Velocidad; 66 en total, máx. 32).
  - Hasta 4 porqués, en verde lo que gana y en rojo lo que pierde. Por ejemplo: «Más rápido que Garchomp (31 % de los
    equipos)», «Aguanta Draco Meteoro de Charizard-Y 15 de 16 veces», «KO en 2 golpes a Primarina siempre».
  - Una casilla para usar o no la propuesta en ese Pokémon. Si la propuesta no mejora nada: «Ya está bien así».
- Una casilla **«Cambiar también la naturaleza»** (apagada por defecto).
- **«Aplicar»** guarda el equipo con los SP elegidos. La versión anterior se mueve a `_a_borrar/equipos/`. Al pegar un
  paste, lo que se guarda ya es la versión ajustada. Después la ficha se vuelve a calcular.
- Objeto, habilidad y movimientos no se tocan nunca.

## Cómo se calcula (decisión de Claude)

Objetivos sacados del meta: los Pokémon que salen en al menos el 5 % de los equipos descargados, cada uno con su set
más usado (lo mismo que usa «Cuidado con»). Cada objetivo pesa según su % de uso.

1. **Velocidad**: ser más rápido que cada uno (o, si el Pokémon es lento o su equipo lleva Espacio Raro, no gastar en
   Velocidad). Sólo cuentan los que se pueden alcanzar con 32 SP o menos.
2. **Aguantar**: el mejor ataque de cada uno contra este Pokémon (con su Mega, el clima automático y el daño a dos
   objetivos si el ataque da a los dos). Se cuenta cuántas de las 16 tiradas aguanta.
3. **Pegar**: el mejor ataque de este Pokémon contra cada uno: KO de un golpe o de dos.

En Champions cada SP suma un punto de stat (con el ajuste de la naturaleza), así que se prueban los repartos útiles:
la Velocidad justa para cada objetivo de velocidad, el ataque justo para cada objetivo de KO y el resto repartido entre
PS y defensas en pasos pequeños. Gana el reparto con más peso de objetivos cumplidos; si empatan, el de más aguante.
Todo el cálculo va en el motor (Node), sin ir y volver por cada reparto: un equipo debería tardar segundos.

## Enfoques considerados

- **Objetivos contra el meta (elegido)**: exacto, rápido y explicable; los porqués son justo lo que el usuario quiere ver.
- Copiar el reparto del set real más parecido (lo que ya hace la importación con las hojas sin SP): sencillo, pero no
  es «el mejor según el meta», sólo el más común.
- Simular partidas con cada reparto: lento (minutos por equipo), con ruido, y no explica por qué.

## Fuera de alcance

- Crear equipos. Cambiar objeto, habilidad o movimientos.
- Intimidación, Refuerzo, pantallas y ataques con subidas: no se tienen en cuenta (se dice en el panel en una línea).
- No se garantiza que la propuesta gane más partidas: cumple más objetivos frente a los sets más usados.

## Para quien lo construya

- Pruebas: el reparto respeta 66 / 32; un objetivo de velocidad se cumple con la Velocidad justa; aplicar mueve la versión
  anterior a `_a_borrar`; un equipo ya óptimo dice «Ya está bien así».
- Sin scroll de página a 1920 × 960 y 1366 × 658 (el panel se desplaza por dentro si hace falta).
- Pesos exactos, umbral del 5 %, cuántos porqués enseñar y el paso de las defensas: a criterio, midiendo que la
  propuesta tenga sentido con los equipos del usuario (Froslass + Latios, Metagross + Regieleki, Raichu-Y + Latias).
