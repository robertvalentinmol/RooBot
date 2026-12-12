# Lo que trae el rival al team preview, aprendido de partidas reales — plan corto

> Ejecución en línea (superpowers:executing-plans). Enfoque aprobado por el usuario («si», 2026-12-12).

**Goal:** que la app prediga los leads y los 4 del rival con frecuencias de partidas reales en vez de la fórmula
escrita a mano (que acierta su lead 10 de cada 100; un modelo sencillo de frecuencias, 27).

**Por qué (medido el 2026-12-11, 1.318 predicciones de 659 partidas con hojas abiertas):** lead a la primera: app 10,
frecuencias 27 (azar 7); lead entre los 3 primeros: frecuencias 51; de sus 4, app 2,8 y frecuencias 3,0 (azar 2,7);
la app es muy confiada (cuando dice 60–80 %, sale el 7 %).

## Diseño

- `vgclab/uso_rival.py` cuenta, de las repeticiones guardadas (`logs/calibracion/replays`, 10.144 en el PC), para cada
  Pokémon: en cuántos equipos está, cuántas veces sale de lead y, en las partidas donde se ven los 4, cuántas veces lo
  traen; y para cada pareja, cuántas veces salen juntos de lead. Reg M-D cuenta ×3. Escribe `engine/rival_uso.json`.
  `python -m vgclab.uso_rival` lo recalcula (y una opción del mantenimiento).
- El motor (`engine/coach.js`) lee ese archivo. Lead de una pareja: `log lr(a) + log lr(b) + 0,5·log(15·pr(a,b)) +
  γ·(encaje contra tu equipo de la fórmula de ahora)`, normalizado entre las 15 parejas; γ se elige midiendo.
  Pokémon con pocos datos: se apoyan en la media (1 de cada 3 sale de lead, 2 de cada 3 viene). Sin archivo: la
  fórmula de ahora.
- Los dos de atrás: los dos que más se traen (frecuencia) entre los cuatro restantes.
- Se siguen usando como mucho 4 leads del rival para simular.

## Tareas

1. `uso_rival.py` + tests con repeticiones de prueba.
2. Motor: modelo nuevo con γ; tests de node.
3. Medir con las 659 partidas (archivo hecho sin esas partidas): lead a la primera, entre los 3 primeros, los 4,
   y calibración; elegir γ. Freno: si no mejora claramente a la app de hoy, parar y avisar.
4. Generar el archivo en el PC con sus 10.144 repeticiones; opción en el mantenimiento.
5. Manual, README, `APP_VERSION` 67, tests, capturas del team preview, instalar comprobando diferencias, preguntar
   por el commit.
