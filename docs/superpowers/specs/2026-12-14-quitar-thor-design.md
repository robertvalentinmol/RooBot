# v73 · RooBot sólo en el ordenador (sin AYN Thor)

Fecha: 2026-12-14 · Decidido por el usuario: «La quito entonces».

## Qué se quita

- **Sincronizar PC ↔ Thor**: `vgclab/sincronizar.py`, su página en Ajustes, las rutas `/api/sync*`, el receptor por la wifi
  y las marcas de «borrado» que sólo servían para no recuperar cosas al sincronizar. Sus pruebas
  (`tests/test_sincronizar.py` y las de sincronizar en otras pruebas) se van con él.
- **Manejo con mando y flechas**: `web/js/11-mandos.js`, el ajuste «Mando: cambiar A y B» (`mandoAB`, se limpia de
  `ajustes.json` al leerlo) y su CSS.
- **Scripts de la Thor**: la carpeta `thor/` (Termux).
- **Copia de imágenes del PC por la wifi** en «Preparar para jugar sin internet». La descarga de internet se queda.
- Textos de la Thor en la app, el README, el README en inglés, el manual y la página de «servidor apagado» (sw.js).

Nada se borra: los archivos van a `_a_borrar/thor_v73/`, igual que `logs/sync.json` y `logs/sync_borrados.json`.

## Qué se queda

- **Opción G** de `mantenimiento.bat`: sube los cambios a GitHub como copia de seguridad (sólo cambia el texto).
- **Preparar para jugar sin internet** en el PC.
- El CSS para ventanas bajas: sólo actúa por debajo de 600 px de alto, así que no cambia nada en el PC ni el portátil.
  Ya no se prueba a 853 × 480: las pantallas son 1920 × 960 y 1366 × 658.
- Los contadores de logros (`repaso_contador.json`) mantienen su formato por dispositivos y se siguen sumando;
  lo nuevo se apunta en «pc».
