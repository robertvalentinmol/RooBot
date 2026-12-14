# Mantenimiento desde la app (v72)

Fecha: 2026-12-14 · Estado: hecho (pedido del usuario).

- «Ajustes → Mantenimiento»: las opciones 1 a 7 de mantenimiento.bat, cada una con su botón (dos toques para empezar),
  su duración, si necesita internet, si luego hay que reiniciar la app y una descripción de lo que hace.
- `vgclab/mantenimiento.py`: un proceso por paso (`python -m vgclab.…`, los mismos que el .bat), uno detrás de otro;
  la app enseña el paso, el tiempo, las últimas líneas y, si falla, el motivo en una línea. Una tarea a la vez.
  «Parar» corta el paso y lo que cuelga de él (taskkill /T en Windows, grupo de procesos en Linux). Todo queda en
  `logs/mantenimiento.log`. Al acabar, la app vuelve a leer los nombres de los equipos y el meta.
- Importar sigue a `:hacer_importar` del .bat: hoja de la regulación (y equipos_nuevos.txt) o sólo equipos_nuevos.txt;
  sin ninguno de los dos, avisa en vez de abrir el Bloc de notas.
- Fichas de «Mi equipo»: guardan cuántos equipos de la regulación había (`metaN`); si cambian (equipos nuevos), se
  vuelven a medir solas al abrirlas.
- No se añaden las opciones 8, 9, R ni G (subir a GitHub): siguen en el .bat.
