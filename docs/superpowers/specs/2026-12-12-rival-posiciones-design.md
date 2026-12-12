# Posiciones: el rival puede cambiar y proteger, y «lo más probable que haga» (v69)

Fecha: 2026-12-12 · Estado: instalada la alternativa (aprobada por el usuario tras ver la medición): nota contra un rival que juega bien con Protect y cambio siempre; «lo más probable» con la mezcla mitad y mitad.

## Lo que quiere el usuario

Elegir la jugada óptima (arriesgarse para sacar valor), sabiendo que el rival puede salirse del plan, y además
saber qué es lo más probable que haga un jugador real.

## Cambios

1. **Respuestas del rival** (`engine/search.js`, `coverJoints`): entre sus 8 jugadas conjuntas siempre hay, para
   cada Pokémon suyo que pueda, un Protect y un cambio (la mejor jugada conjunta con eso). Se apaga con
   `ROOBOT_RIVAL_COBERTURA=0`.
2. **La experiencia del rival** (`policy_logp` con `side: 1`): probabilidad de cada respuesta según lo que hacen los
   jugadores reales.
3. **Lo que se espera del rival** (`engine_client.mezclar_col`):
   - para la nota, `ROOBOT_MEZCLA_RIVAL` (0 = rival que juega bien, el equilibrio de la tabla; 0,5 = la opción A);
   - para «Lo más probable que haga el rival» (información en el veredicto), mitad y mitad
     (`ROOBOT_MEZCLA_PROBABLE`, 0,5).

## Medición

Revisión del usuario (52 desacuerdos juzgados, partidas de M-C; la experiencia aprendió de M-D):

| Variante | Errores falsos | Aciertos de la app |
|---|---|---|
| Antes (v68) | 10 de 52 | 1 de 3 |
| Sólo Protect y cambio siempre | 10 de 52 | 1 de 3 |
| Sólo mezcla 50/50 en la nota | 13 de 52 | 2 de 3 |
| Las dos (opción A) | 14 de 52 | 2 de 3 |
| Las dos, mezcla 25/75 | 13 de 52 | 1 de 3 |

Predicción del rival en 25 partidas del banco limpio (337 turnos):

- Su jugada está entre las 8 que mira la app: 52 → 57 de cada 100; por Pokémon 77 → 82.
- Cuando cambia, la app lo contaba 10 → 49 de cada 100; cuando protege, 82 → 100.
- Lo más probable (jugada de los dos): equilibrio 28, experiencia 23, mitad y mitad 28 de cada 100.
- Lo más probable por Pokémon: equilibrio 39, experiencia 34, mitad y mitad 40 de cada 100.

Acuerdo con jugadores de 1300+ (12 partidas de la mitad de ajuste del banco limpio, 192 decisiones), nota contra
un rival que juega bien:

| Variante | Buena | Aceptable | Error |
|---|---|---|---|
| Antes (v68) | 61,5 % | 33,9 % | 4,7 % (9) |
| Protect y cambio siempre | 59,9 % | 37,5 % | 2,6 % (5) |

## Propuesta tras medir

La opción A sube los errores falsos (10 → 14 de 52), así que no se instala tal cual. Alternativa: la nota contra un
rival que juega bien, con Protect y cambio siempre (no empeora), y «lo más probable» con la mezcla mitad y mitad.
