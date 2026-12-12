# Team preview: la nota sale sólo del riesgo de la selección (v68)

Fecha: 2026-12-12 · Estado: aprobado por el usuario («así»). Sustituye la nota de
`2026-12-11-teampreview-riesgo-design.md` (v66, partidas simuladas en victorias reales).

## Por qué

El usuario separa dos cosas: la **calidad del team preview** y el **resultado de la partida**. Una selección no se
juzga por cómo acaba la partida, ni real ni simulada, porque el resultado depende de cómo se juega. Que los agujeros
no predigan quién gana partidas reales (49–54 de cada 100) no invalida el criterio.

## Objetivos

- La nota sale **sólo** de 3 criterios (rivales sin respuesta, debilidades compartidas, velocidad), contando con lo
  que suele traer el rival (sus 4) y sus leads probables.
- La recomendada es la de menos riesgo de las 90 opciones (4 de 6 × lead).
- «No me convence» también en el team preview, para recoger desacuerdos y ajustar los criterios.

## No objetivos

- No se cambian las simulaciones, las tandas afinadas, el Bo3 ni la pestaña «El lead» (quedan como información).
- No se toca la nota de las posiciones.

## Diseño

**Riesgo de tu opción** = tus 4 + tu lead, en «Pokémon rivales contra los que tienes un agujero»
(`explicar.riesgo`).

- Contra sus 4 (cada rival pesa su presencia, lo a menudo que lo trae):
  - sin respuesta: ninguno de tus 4 le gana 1 contra 1 (`v ≤ 0` para todos) → 1 × presencia;
  - debilidad compartida: gana a 3 o más de tus 4 (`v < 0`) → 1 × presencia;
  - velocidad: más rápido que 3 o más de tus 4 (`spd < 0`) → 0,5 × presencia.
- Contra sus leads probables (cada lead pesa su p): lo mismo, tu lead contra su lead (ninguno de tus dos le gana,
  gana a los dos, más rápido que los dos).
- El lead pesa en total lo mismo que los 4 juntos: la parte del lead se multiplica por
  `Σ presencia / Σ (p × 2)` (normalmente 4 / 2 = 2).
- Con dos piedras Mega, la Mega que deja menos riesgo.

**Nota**: pérdida = tu riesgo − el menor de las 90.

| Pérdida | Veredicto | Puntos |
|---|---|---|
| < 0,5 | Correcta | `100 · (1 − pérdida / 2,5)`, mínimo 90 |
| 0,5 – 1 | Aceptable | 80 – 60 |
| ≥ 1 | Mejorable | 60 o menos |

1 punto de riesgo ≈ tener un rival sin respuesta más que con la mejor opción.

**Empates**: menos riesgo → mejor cobertura 1 contra 1 → mejor turno 1.

**Dificultad (rating)**: según cuántas de las 90 opciones son correctas: 1 → 2000, 21 o más → 1000.

**Interfaz**: veredicto con «Riesgo X · el mínimo, Y»; recuadro «Riesgo» (la tuya y la recomendada, con cada
agujero y su peso); «Por qué» con la diferencia principal; una línea de información con las partidas simuladas;
botón «No me convence» (guarda en `logs/dudas_tp.json`, con el setup para recalcular).

## Calibración con datos reales (honesta)

Con los 8 team previews guardados en «Repasar errores» (sesgados: ya eran fallos con la nota anterior): 1 correcta,
1 aceptable, 6 mejorables. De media, sólo unas 5 de las 90 opciones salen correctas. Suavizar la velocidad o el lead
apenas cambia las notas de esas 8 (las selecciones tenían agujeros claros). Se ajusta con «No me convence».
