/* RooBot · moverse con el mando (AYN Thor) o con las flechas del teclado, sin ratón.
   - Cruceta / joystick izquierdo / flechas: pasan el foco al botón más cercano en esa dirección.
   - A (o Intro): pulsa el botón con foco.   B (o Esc): atrás (cierra un recuadro o vuelve a la página anterior).
   - L / R: sección anterior / siguiente del menú.   Start: sesión de hoy.   Select: plegar el menú.
   En Ajustes se puede cambiar A por B (mandos con los botones al estilo Nintendo).
   Los archivos de web/js se cargan en orden (ver index.html). */
(function(){
  const SEL = 'label.aj-sw, button:not([disabled]), a[href], input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"]), .lt, .nav, .mv, .fd, .med, .wkc';
  let actual = null, modo = false;
  const visible = el => {
    if (!el.isConnected || el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const z = typeof ZOOM === 'function' ? ZOOM() : 1;
    if (r.bottom < 0 || r.right < 0 || r.top > innerHeight / z || r.left > innerWidth / z) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
  };
  // si hay un recuadro abierto (resumen de la semana, informe…), sólo dentro de él
  const raiz = () => document.querySelector('.sem-modal') || document.body;
  const candidatos = () => [...raiz().querySelectorAll(SEL)].filter(el => visible(el) && !el.closest('.sw input') && !(el.tagName === 'INPUT' && el.type === 'checkbox' && el.closest('.aj-sw')));
  const centro = el => { const r = el.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2, r}; };
  function marcar(el){
    if (actual) actual.classList.remove('gp-foco');
    actual = el;
    if (!el) return;
    el.classList.add('gp-foco');
    try { el.focus({preventScroll: true}); } catch(e){}
    el.scrollIntoView({block: 'nearest', inline: 'nearest'});
    document.documentElement.classList.add('con-mando');
  }
  function inicial(){
    const c = candidatos();
    return c.find(el => el.matches('.sem-modal .btn.primary, #controls .mv, .acc-ses, .lt, .btn.primary')) || c[0] || null;
  }
  function mover(dx, dy){
    modo = true;
    if (!actual || !actual.isConnected || !visible(actual)) return marcar(inicial());
    const a = centro(actual), cands = candidatos().filter(el => el !== actual && !actual.contains(el) && !el.contains(actual));
    let mejor = null, mejorD = Infinity;
    for (const el of cands) {
      const b = centro(el), vx = b.x - a.x, vy = b.y - a.y;
      const along = dx ? vx * dx : vy * dy;              // cuánto avanza en la dirección pedida
      if (along <= 4) continue;
      // solapamiento en el eje perpendicular: preferir lo que está «en línea»
      const solapa = dx ? Math.max(0, Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top))
                        : Math.max(0, Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left));
      const lateral = dx ? Math.abs(vy) : Math.abs(vx);
      if (solapa <= 0 && lateral > along * 2.5) continue;      // muy de lado: no es «en esa dirección»
      const d = along + lateral * (solapa > 0 ? 0.3 : 2.2) - solapa * 0.2;
      if (d < mejorD) { mejorD = d; mejor = el; }
    }
    if (mejor) marcar(mejor);
  }
  function pulsar(){
    if (!actual || !actual.isConnected) return marcar(inicial());
    if (actual.matches('input[type=text], input:not([type]), textarea')) { actual.focus(); return; }
    actual.click();
    setTimeout(() => { if (actual && !actual.isConnected) marcar(null); }, 50);
  }
  function atras(){
    const m = document.querySelector('.sem-modal');
    if (m) { m.remove(); marcar(inicial()); return; }
    if (typeof hideTip === 'function') hideTip();
    history.back();
  }
  function seccion(paso){
    const navs = [...document.querySelectorAll('#rail .nav[data-kind]')].filter(visible);
    const i = navs.findIndex(n => n.classList.contains('on'));
    const sig = navs[(i + paso + navs.length) % navs.length];
    if (sig) { sig.click(); setTimeout(() => marcar(inicial()), 400); }
  }
  // ---- teclado: flechas, Intro y Esc (sólo si no estás escribiendo)
  addEventListener('keydown', e => {
    const t = e.target, escribiendo = t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable);
    if (escribiendo && !(e.key === 'Escape')) return;
    const dir = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (dir) { e.preventDefault(); mover(...dir); return; }
    if (e.key === 'Escape' && modo) { e.preventDefault(); if (escribiendo) t.blur(); else atras(); }
  }, true);
  addEventListener('mousemove', () => { if (modo) { modo = false; document.documentElement.classList.remove('con-mando'); if (actual) actual.classList.remove('gp-foco'); } }, {passive: true});
  // ---- mando (Gamepad API): se lee 60 veces por segundo mientras haya uno conectado
  const prev = {}, repite = {};
  let bucle = null;
  const BOT = {A: 0, B: 1, L: 4, R: 5, SELECT: 8, START: 9, ARRIBA: 12, ABAJO: 13, IZQ: 14, DER: 15};
  function leer(){
    bucle = null;
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) return;
    const g = pads[0], ahora = performance.now(), cambiaAB = typeof AJ !== 'undefined' && AJ.mandoAB;
    const pul = i => !!(g.buttons[i] && g.buttons[i].pressed);
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    const dirs = {izq: pul(BOT.IZQ) || ax < -0.55, der: pul(BOT.DER) || ax > 0.55, arr: pul(BOT.ARRIBA) || ay < -0.55, aba: pul(BOT.ABAJO) || ay > 0.55};
    for (const [k, on] of Object.entries(dirs)) {
      if (on && (!prev[k] || ahora > repite[k])) {
        repite[k] = ahora + (prev[k] ? 110 : 320);
        mover(k === 'izq' ? -1 : k === 'der' ? 1 : 0, k === 'arr' ? -1 : k === 'aba' ? 1 : 0);
      }
      prev[k] = on;
    }
    const boton = (nombre, i, fn) => { const on = pul(i); if (on && !prev[nombre]) { modo = true; fn(); } prev[nombre] = on; };
    boton('a', cambiaAB ? BOT.B : BOT.A, pulsar);
    boton('b', cambiaAB ? BOT.A : BOT.B, atras);
    boton('l', BOT.L, () => seccion(-1));
    boton('r', BOT.R, () => seccion(1));
    boton('start', BOT.START, () => goNav('sesion'));
    boton('select', BOT.SELECT, () => { const f = $('#railFold'); if (f) f.click(); });
    // el joystick derecho desplaza lo que tenga barra (la lista, el registro…)
    const ry = g.axes[3] || 0;
    if (Math.abs(ry) > 0.3) {
      let el = actual; while (el && el !== document.body && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      (el && el !== document.body ? el : document.scrollingElement).scrollBy(0, ry * 14);
    }
    bucle = requestAnimationFrame(leer);
  }
  addEventListener('gamepadconnected', () => { if (!bucle) bucle = requestAnimationFrame(leer); setTimeout(() => { modo = true; if (!actual) marcar(inicial()); }, 300); });
  addEventListener('gamepaddisconnected', () => { if (bucle) cancelAnimationFrame(bucle); bucle = null; });
  // si el mando ya estaba conectado al abrir la app
  setTimeout(() => { if (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean) && !bucle) bucle = requestAnimationFrame(leer); }, 1000);
  // al cambiar de página, el foco salta al principal de la nueva
  const obs = new MutationObserver(() => { if (modo && (!actual || !actual.isConnected)) marcar(inicial()); });
  obs.observe(document.body, {childList: true, subtree: true});
})();
