# Veredicto por riesgo (posiciones y team preview)

Fecha: 2026-12-11 · Estado: aprobado en conversación con el usuario

## Por qué

El usuario quiere entrenar para jugar **seguro**: una buena jugada es la que sale razonablemente bien haga lo que haga
el rival, aunque contra alguna respuesta no sea la que más gana. Hoy la app juzga por **valor esperado** frente a la
mezcla de respuestas que cree probable (equilibrio del juego de un turno), y la vara de medir ha sido coincidir con
jugadores de 1500+. Dos datos lo hacen urgente:

- En «Revisar la app», cuando llama «error» a un jugador de 1500+ casi nunca tiene razón (3 de 55 al principio;
  hoy aún 10–15 errores falsos de 52), y los que quedan son de objetivo/ataque, que dependen de adivinar al rival.
- El team preview predice poco quién gana de verdad (659 partidas reales con hojas abiertas: AUC 0,55; el turno 1
  no predice nada, AUC 0,52) y su nota es mucho más dura de lo que justifica (35 puntos de victorias simuladas ≈ 5
  puntos de victorias reales).

## Objetivos

- Posiciones: la jugada recomendada es **la más segura entre las que no pierden mucho valor**.
- La corrección castiga sólo el riesgo que sobra, con tres franjas (ver abajo).
- La explicación dice en concreto cuál es tu peor caso (qué respuesta del rival y qué pierdes) frente al de la segura.
- Team preview: la misma idea con agujeros de la selección (cobertura, debilidades compartidas, velocidad) a partir
  del cálculo de daño y velocidad reales, no de las partidas simuladas.

## No objetivos

- No se cambia el motor de búsqueda ni el juez (valor de una posición).
- No se busca coincidir más con jugadores de 1500+: deja de ser la vara principal.
- No se elimina la información de las partidas simuladas del team preview: queda como dato, con su valor real al lado.

## Anti-objetivos

- Que la «más segura» sea casi siempre Protect o cambiar (no perder nada sin hacer nada): por eso sólo compiten las
  jugadas cercanas en valor.
- Que cada jugada valiente sea un fallo: sólo es fallo si arriesgas mucho más habiendo una segura casi igual de buena.

## Enfoques considerados

1. **La más segura, sin más** (maximin puro): demasiado conservadora (Protect/cambio), descartada.
2. **La más segura entre las que no pierden mucho valor** (elegida por el usuario).
3. **Enseñar las dos y medir el riesgo de más**: la explicación lo hará igualmente, pero la recomendación es la 2.

Para la corrección, el usuario eligió la opción «según cuánto riesgo» (frente a «siempre fallo» o «sólo aviso»).

## Diseño (posiciones)

Con la tabla que ya calcula la app (tus K jugadas × las K respuestas plausibles del rival; valores en −1..1,
0,10 = 5 puntos de opciones de ganar):

- `q[i]`: valor esperado de tu jugada i frente a la mezcla del rival (como ahora).
- `peor[i] = min_j M[i][j]` sobre las respuestas plausibles del rival (las K columnas de la búsqueda).
- **Cerca**: jugadas con `q[mejor] − q[i] < 0,20` (las que hoy no serían error).
- **Segura**: entre las cercanas, la de mayor `peor[i]` (a igualdad, la de más valor).
- **Riesgo de tu jugada** = `peor[segura] − peor[tuya]`.
- Veredicto:
  - si tu jugada no está cerca (pierde ≥ 0,20 de valor): error por valor, como ahora;
  - riesgo < 0,10: **Correcta**;
  - 0,10 ≤ riesgo < 0,30: **Correcta, pero arriesgada** (no baja el rating; avisa y enseña la segura);
  - riesgo ≥ 0,30 (≈ perder un Pokémon que la segura no pierde): **Fallo por riesgo**.
- Los umbrales 0,10 / 0,30 son de arranque y se ajustan con los juicios del usuario.
- Explicación: para tu jugada y la segura, la respuesta del rival de su peor caso y quién cae (probabilidad), con
  `outcome` en un mundo posible.

## Diseño (team preview)

- Valor: el de ahora, pero sin el turno 1 (no predice nada) y en escala de victorias reales estimadas.
- Riesgo de una selección: sus agujeros frente a cada selección plausible del rival (sus 4 y sus leads más probables):
  rivales sin respuesta entre tus 4, debilidades compartidas (varios de tus 4 débiles al mismo rival) y velocidad.
  Peor caso sobre las selecciones del rival.
- Recomendación y corrección: las mismas tres franjas (segura entre las cercanas en valor).

## Cómo se mide

- Juicios del usuario en «Mis dudas» y «Jugadores fuertes».
- Prueba objetiva con partidas reales: si las jugadas/selecciones con peor «peor caso» pierden más a menudo.
- Estabilidad: el peor caso con otra tanda de semillas no debe cambiar la jugada segura (el prototipo lo mide).

## Lo que queda a criterio de quien lo construya

- Cómo mostrarlo en pantalla (respetando el estilo de la v63 y que todo quepa en PC, portátil y Thor).
- Si en finales (resolutor hasta el final) el peor caso se calcula sobre su propia tabla.
