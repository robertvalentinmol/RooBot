# Team preview: nota en victorias reales y agujeros como información

Fecha: 2026-12-11 · Estado: enfoque aprobado por el usuario («si»), sustituye la parte de team preview de
`2026-12-11-riesgo-design.md`.

## Por qué

El usuario siente que el team preview le da «demasiada mala nota» y quiere que juzgue el **riesgo** de la selección
(quién cubre a quién, debilidades, velocidad) más que el resultado de partidas simuladas.

Medido con 659 partidas reales con hojas abiertas (de cada 100, cuántas acierta quién gana; azar = 50, ruido ±4):

| Medida | Acierta |
|---|---|
| Partidas simuladas (40 % de la nota actual) | 55 |
| Turno 1 (40 %) | 52 |
| Cobertura 1 contra 1 (20 %) | 54 |
| Rivales sin respuesta entre tus 4 | 52 |
| Rivales que pueden con 2+ / 3+ de tus 4 | 51 / 51 |
| Rivales más rápidos que 3+ de los tuyos | 53 |
| Agujeros de más frente a tu mejor selección posible | 49–54 |

Sólo las partidas simuladas se separan algo del azar, y 35 puntos de victorias simuladas ≈ 5 puntos de victorias
reales. Ninguna medida de agujeros predice quién gana. Es lo mismo que se vio en las posiciones (v65): el riesgo
sirve para pensar, no para poner nota.

## Objetivos

- La nota sale de las partidas simuladas, **convertida a victorias reales estimadas**: mucho menos dura y honesta con
  lo que se sabe.
- Los **agujeros** de tu selección (y de la recomendada) se enseñan como información, sin nota.
- La selección recomendada es, entre las casi igual de buenas, la que menos agujeros tiene.

## No objetivos

- No se cambian las partidas simuladas, las tandas afinadas ni el motor.
- No se quita el detalle del lead (pestaña «El lead»): queda como explicación.

## Anti-objetivos

- Que la nota castigue algo que los datos no respaldan (turno 1, cobertura, agujeros).
- Que la nota deje de distinguir una selección claramente peor (unas 4 victorias reales de cada 100 o más).

## Enfoques considerados

1. **Nota por agujeros (riesgo)**, lo que pedía el diseño anterior: descartado, los agujeros no predicen (tabla).
2. **Nota sólo por partidas simuladas en victorias reales + agujeros informativos** (elegido por el usuario).
3. **Dejarlo como está**: descartado, el 60 % de la nota (turno 1 y cobertura) no predice nada.

## Diseño

- Pesos de la selección: turno 1 **0,05** (sólo desempata el lead entre opciones con los mismos 4), partidas
  simuladas 1, cobertura 0.
- Pérdida en victorias reales: `real = 50 × Δpartida / 7` puntos de cada 100 (Δpartida en la escala −1…+1 de las
  partidas simuladas; 0,10 = 5 puntos simulados; ÷7 porque 35 simulados ≈ 5 reales).
- Franjas: menos de 2 puntos reales → «Selección correcta»; de 2 a 4 → «Selección aceptable»; 4 o más →
  «Selección mejorable». Puntos: `100 × (1 − real/10)`, mínimo 0 (90 como mínimo si es correcta, como ahora).
- Agujeros de una selección de 4, frente a los rivales que suelen venir (presencia ≥ 20 %), con una sola Mega (la
  que menos agujeros deja): rivales a los que ninguno de tus 4 gana 1 contra 1; rivales que pueden con 3 o más de tus
  4; rivales más rápidos que 3 o más de tus 4. Peso = suma de presencias de los dos primeros tipos.
- Recomendada: entre las opciones (ya afinadas) a menos de 2 puntos reales de la de más valor, la de menos peso de
  agujeros; empate → la de más valor.
- Pantalla: el subtítulo dice las victorias simuladas y su equivalente real; un bloque «Agujeros» con los de tu
  selección y, si es otra, los de la recomendada. Cabe en PC, portátil y Thor.

## Cómo se mide

- Con el historial de team preview del usuario (`logs/tp_historial.json`): cuántas de sus selecciones pasadas eran
  «mejorable» antes y cuántas lo serían ahora.
- Tests de las franjas, de los agujeros (con una sola Mega) y de la recomendada.

## A criterio de quien lo construya

- Textos exactos y el aspecto del bloque «Agujeros», en el estilo de la v63.
- Cómo calcular la dificultad del ejercicio para el rating con la nueva escala (que salga parecida a la de ahora).
