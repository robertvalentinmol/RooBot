# v75 · Más certeza en las medidas contra el meta

Fecha: 2026-12-16 · Aprobado por el usuario («si» a las tres mejoras, aceptando que la ficha y el ajuste de SP tarden más).

## Para qué

Las leads, «Cuidado con» y «Ajustar SP al meta» se apoyaban en pocos datos: 12 equipos con muy pocas simulaciones,
sólo el set más usado de cada Pokémon y todos los equipos pesando igual. Se quiere más certeza aunque tarde más.

## Qué cambia

1. **Peso de cada equipo del meta** (casi gratis). Cada equipo descargado pesa según lo reciente que es y cómo quedó:
   - reciente: `0,5 ^ (días desde su fecha hasta la fecha más nueva de los descargados / 30)`; sin fecha, 1;
   - puesto: Champion o 1st ×2; Runner Up o 2nd ×1,7; Top 4, 3rd o 4th ×1,5; Top 8 o 5th–8th ×1,3;
     Top 16 o 9th–16th ×1,15; «Peak …» (ladder) ×1,2; el resto ×1.
   - Con esos pesos salen el % de uso de cada Pokémon (objetivos de SP, orden de «Cuidado con», Pokémon de «bueno
     contra / flojea contra» de las leads) y la media de cada lead entre los rivales.
2. **Leads con más rivales y más simulaciones**: 30 equipos en vez de 12, elegidos por peso y sin repetir más de 2 veces
   la misma pareja de Megas (para cubrir más del meta); cada lead con 4 simulaciones en vez de 2. La ficha tarda unos
   3–4 minutos la primera vez y se guarda como siempre. Las fichas de antes se rehacen al abrirlas (`FICHA_V` sube).
3. **Varios sets por Pokémon**: de cada Pokémon, sus variantes (objeto, habilidad y naturaleza) que salen en al menos el
   25 % de sus equipos, hasta 3, cada una con su parte del peso.
   - **Ajustar SP**: cada variante es un objetivo, con peso = % del Pokémon × parte de la variante. Si un Pokémon tiene
     más de una variante, los porqués dicen cuál: «Garchomp (Choice Scarf)».
   - **«Cuidado con»**: de las variantes comunes se enseña la más peligrosa para tu equipo (más golpes fuertes; si
     empatan, más daño), y la tabla dice con qué objeto («con Choice Scarf»).

## Enfoques considerados

- Lo elegido: más rivales, más simulaciones, variantes y pesos, sin cambiar cómo se calcula cada cosa.
- Medir contra todos los equipos descargados: demasiado lento (decenas de minutos por ficha).
- Sólo pesos, sin más rivales: casi gratis, pero no quita el ruido de las leads.

## Fuera de alcance

- Conseguir más equipos (eso es la tarea 2 de Mantenimiento).
- Cambiar el modelo de daño, las simulaciones o los objetivos de SP.

## Para quien lo construya

- Pruebas: pesos (reciente y puesto), selección de 30 rivales con el tope de 2 por pareja, media ponderada de las leads,
  variantes ≥ 25 % (hasta 3), objetivos de SP por variante con etiqueta, «Cuidado con» elige la variante más peligrosa.
- El motor usa `foe` como clave de sus tablas: con variantes, la clave y la etiqueta pasan a ser el nombre de la variante.
- Medir tiempos en el contenedor y decirlos con honestidad.
