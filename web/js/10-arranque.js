/* RooBot · historial de la barra lateral y arranque de la app. Los archivos de web/js se cargan en orden (ver index.html). */
async function loadHistory(){
  comprobarMedallas();
  try {
    const h = await api('/api/history');
    const rp = h.repaso || {};
    let html = '';
    const rt = h.rating || {};
    if (rt.general) {
      const wk = x => x ? ` <em class="${x > 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${x} esta semana</em>` : '';
      html += `<div class="chip rt"><div class="big"><b>${rt.general.r}</b><span>rating</span></div>${wk(rt.general.week).trim()}</div>`;
    }
    $('#hist').innerHTML = html;
    $('#repasoCnt').textContent = rp.pendientes || '';

  } catch(e){}
}
/* selectores de equipo por secciones: tus equipos, los de torneos (y ladder) y el resto de la regulación */
function fillTeams(teams){
  const REGN = ((document.querySelector('.brand small') || {}).textContent || '').replace(/^.*·\s*/, '');
  const GRUPOS = {mios: 'Tus equipos', torneo: `${REGN} · torneos y ladder`, otros: `${REGN} · más equipos`};
  for (const sel of [$('#team'), $('#rival')]) {
    const keep = sel.value;
    sel.querySelectorAll('optgroup').forEach(g => g.remove());
    const gs = {};
    for (const t of teams) {
      const g = t.grupo || 'otros';
      if (!gs[g]) { gs[g] = document.createElement('optgroup'); gs[g].label = GRUPOS[g] || g; sel.appendChild(gs[g]); }
      const op = new Option((g === 'mios' && sel.id === 'team' ? '★ ' : '') + t.name, t.path);
      if (t.info) op.title = t.info;
      gs[g].appendChild(op);
    }
    if (keep && teams.some(t => t.path === keep)) sel.value = keep;
  }
}
/* añadir un equipo tuyo desde pokepast.es (o el texto de Showdown) */
function addTeamForm(f){
  if (!f) return;
  f.innerHTML = `<textarea id="eqSrc" rows="3" placeholder="Enlace de pokepast.es (https://pokepast.es/…) o el equipo en texto de Showdown"></textarea>
    <div class="row"><input id="eqName" placeholder="Nombre (opcional)" maxlength="80"><button class="btn primary" id="eqGo">Añadir</button><button class="btn" id="eqSP" title="Antes de añadirlo: los SP que cumplen más objetivos contra los Pokémon más usados">${ic('barras')} Ajustar SP</button><button class="btn" id="eqCancel">Cancelar</button></div>
    <div id="eqMsg" class="muted"></div>`;
  f.hidden = false; $('#eqSrc').focus();
  $('#eqCancel').onclick = () => { f.hidden = true; f.innerHTML = ''; };
  // v74: ajustar SP antes de guardar: el cuadro se queda con el equipo ya ajustado y se añade como siempre
  $('#eqSP').onclick = () => {
    const msg = $('#eqMsg');
    if (!$('#eqSrc').value.trim()) { msg.className = 'bad'; msg.textContent = 'Pega antes el equipo (enlace de pokepast.es o texto)'; return; }
    abrirSP({source: $('#eqSrc').value, alAplicar: t => { $('#eqSrc').value = t; msg.className = 'muted'; msg.textContent = '✓ SP ajustados. Ahora pulsa «Añadir».'; }});
  };
  $('#eqGo').onclick = async () => {
    const msg = $('#eqMsg'); $('#eqGo').disabled = true; msg.className = 'muted'; msg.textContent = 'Descargando y comprobando el equipo…';
    try {
      const r = await api('/api/team/add', {source: $('#eqSrc').value, nombre: $('#eqName').value});
      fillTeams((await api('/api/teams')).teams);
      $('#team').value = r.path; try { localStorage.setItem('vgclab.team', r.path); } catch(e){}
      setStatus(`Equipo añadido: <b>${esc(r.name)}</b>${r.notas && r.notas.length ? ' · ' + esc(r.notas.join('; ')) : ''}`);
      f.hidden = true; f.innerHTML = '';
      PLAN = null; enterPlan('ficha');
    } catch(e){ msg.className = 'bad'; msg.textContent = e.message || String(e); $('#eqGo').disabled = false; }
  };
}

async function init(){
  try { AJ = Object.assign(AJ, await api('/api/ajustes')); } catch(e){}
  document.body.classList.toggle('sin-anim', AJ.animaciones === false);
  aplicarFondo(); aplicarLetra(); aplicarTamPk(); aplicarAcces();
  const {teams} = await api('/api/teams');
  const mine = $('#team'), riv = $('#rival');
  const saved = (()=>{ try { return localStorage.getItem('vgclab.team'); } catch(e){ return null; } })();
  fillTeams(teams);
  $('.brand').onclick = () => goNav('inicio');
  if (saved && teams.some(t=>t.path===saved)) mine.value = saved;
  // v71: el predeterminado (estrella en «Mi equipo») manda al abrir la app
  if (AJ.equipoPred && teams.some(t => t.path === AJ.equipoPred)) mine.value = AJ.equipoPred;
  // la primera posición se prepara ya, en segundo plano: cuando la pidas sale al momento
  const calentar = () => { if (mine.value) api('/api/preparar', {team: mine.value, kinds: ['mixto']}).catch(() => {}); };
  mine.onchange = () => {
    try { localStorage.setItem('vgclab.team', mine.value); } catch(e){}
    calentar();
    if (document.body.classList.contains('home')) goNav($('.nav[data-kind="libre"].on') ? 'libre' : 'inicio');
    if ($('#planCard').style.display === 'block') { PLAN = null; enterPlan('ficha'); }
  };
  $('#eqNew2').onclick = () => addTeamForm($('#eqAdd2'));
  $('#newBtn').onclick = () => {
    if (SESSION && SESSION.active) return sessionNext();
    // v71: en «Mi equipo» el botón de arriba va de las portadas a la ficha y al revés
    if ($('#kind').value === 'plan' && $('#planCard').style.display === 'block') return enterPlan(PLAN_VISTA === 'portadas' ? 'ficha' : 'portadas');
    newExercise();
  };
  $('#rpGo').onclick = startReplay;
  $('#rival').addEventListener('change', () => { THREAT = null; });

  $('#planRefresh').onclick = () => startPlan(true);
  $('#planSheet').onclick = teamListPDF;
  const readFile = f => { const fr = new FileReader(); fr.onload = () => { $('#rpSrc').value = fr.result; setStatus(`Archivo cargado: ${esc(f.name)}. Pulsa «Analizar partida».`); }; fr.readAsText(f); };
  $('#rpFile').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); };
  const rin = document.querySelector('.rp-in');
  rin.addEventListener('dragover', e => { e.preventDefault(); rin.classList.add('drag'); });
  rin.addEventListener('dragleave', () => rin.classList.remove('drag'));
  rin.addEventListener('drop', e => { e.preventDefault(); rin.classList.remove('drag'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });

  $('#tabMine').onclick = () => { SHEET_TAB = 0; try { localStorage.setItem('vgclab.sheetTab', 0); } catch(e){} showPane('sheet'); };
  $('#tabFoe').onclick = () => { SHEET_TAB = 1; try { localStorage.setItem('vgclab.sheetTab', 1); } catch(e){} showPane('sheet'); };
  $('#tabLog').onclick = () => showPane('log');
  new MutationObserver(() => { if (PANE !== 'log') $('#tabLog').classList.add('unread'); }).observe($('#log'), {childList: true, subtree: true});
  for (const b of document.querySelectorAll('#rail .nav')) b.onclick = () => goNav(b.dataset.kind);
  for (const b of document.querySelectorAll('#rail .nav')) b.title = b.textContent.trim();   // (en la barra estrecha sólo se ven los iconos)

  loadHistory();
  showHome();
  setTimeout(calentar, 1500);       // después de pintar la portada
  let ver = null;
  try { ver = (await api('/api/version')).version; } catch(e){}
  if (ver !== APP_VERSION) {
    const b = $('#oldbanner'); b.classList.add('on');
    b.textContent = 'La app que está abierta es una versión antigua. Cierra la ventana negra de app.bat (o todas, si hay varias) y vuelve a abrir app.bat.';
  }
}
fitStage();
// la ventana de arriba del modo doble pantalla sólo muestra el campo: no arranca la app
if (!document.documentElement.classList.contains('pantalla-arriba'))
  init().catch(e => setStatus(ic('alerta') + ' No puedo hablar con el servidor de la app: '+esc(e.message)));

/* v54: plegar el menú lateral (se recuerda en este navegador) */
(function(){
  const b = $('#railFold'); if (!b) return;
  const pon = on => { document.documentElement.classList.toggle('rail-mini', on); b.title = on ? 'Desplegar el menú' : 'Plegar el menú (sólo iconos)';
    try { localStorage.setItem('roobot.railMini', on ? '1' : '0'); } catch(e){} };
  let ini = false; try { ini = localStorage.getItem('roobot.railMini') === '1'; } catch(e){}
  pon(ini);
  b.onclick = () => pon(!document.documentElement.classList.contains('rail-mini'));
})();
/* v54: «atrás» y «adelante» del navegador (y los botones laterales del ratón) mueven entre las páginas de la app */
const HIST = {on: false};
(function(){
  const orig = goNav;
  goNav = function(k, ...rest){
    if (!HIST.on && typeof k === 'string') {
      const st = history.state || {};
      if (st.nav !== k) history.pushState({nav: k}, '', '#' + k);
    }
    return orig.call(this, k, ...rest);
  };
  try { history.replaceState({nav: 'inicio'}, '', location.pathname + location.search); } catch(e){}
  addEventListener('popstate', e => {
    const k = (e.state && e.state.nav) || 'inicio';
    HIST.on = true;
    try { goNav(k); } finally { HIST.on = false; }
  });
})();

/* v54: pantalla completa */
(function(){
  const b = $('#pantComp'); if (!b) return;
  if (!document.fullscreenEnabled) { b.remove(); return; }
  const marca = () => { const on = !!document.fullscreenElement; document.documentElement.classList.toggle('pc-on', on);
    b.title = on ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa (F11)'; b.querySelector('span').textContent = on ? 'Salir de pantalla completa' : 'Pantalla completa'; };
  b.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  document.addEventListener('fullscreenchange', marca);
})();

/* v56: el registro, plegado por defecto; se abre si lo pulsas (y se recuerda). Dentro, su propia barra para bajar. */
(function(){
  const b = $('#regToggle'), sp = $('#sidepanel'); if (!b || !sp) return;
  const pon = on => { sp.classList.toggle('reg-abierto', on); b.setAttribute('aria-expanded', on ? 'true' : 'false');
    try { localStorage.setItem('roobot.registro', on ? '1' : '0'); } catch(e){} };
  let ini = false; try { ini = localStorage.getItem('roobot.registro') === '1'; } catch(e){}
  pon(ini);
  b.onclick = () => { pon(!sp.classList.contains('reg-abierto')); if (sp.classList.contains('reg-abierto')) { const L = $('#log'); L.scrollTop = L.scrollHeight; } };
  // cuántos turnos hay, para que se sepa que hay algo sin abrirlo
  new MutationObserver(() => { const n = $('#log').querySelectorAll('p.turn').length; $('#regN').textContent = n ? `${n} ${n === 1 ? 'turno' : 'turnos'}` : ''; })
    .observe($('#log'), {childList: true});
})();
/* v56: el menú lateral se ensancha o estrecha arrastrando su borde (doble clic: tamaño normal). Se recuerda. */
(function(){
  const d = $('#railDrag'); if (!d) return;
  const root = document.documentElement, MIN = 170, MAX = 380, NORMAL = 236;
  const pon = w => {
    if (w == null) { root.style.removeProperty('--rail'); return; }
    if (w < 120) { root.classList.add('rail-mini'); root.style.removeProperty('--rail'); }
    else { root.classList.remove('rail-mini'); root.style.setProperty('--rail', Math.max(MIN, Math.min(MAX, w)) + 'px'); }
    dispatchEvent(new Event('resize'));
  };
  let guardado = null; try { guardado = localStorage.getItem('roobot.railW'); } catch(e){}
  if (guardado && !root.classList.contains('rail-mini')) pon(+guardado);
  d.addEventListener('pointerdown', e => {
    e.preventDefault(); d.setPointerCapture(e.pointerId); root.classList.add('arrastrando');
    const z = typeof ZOOM === 'function' ? ZOOM() : 1;
    const mover = ev => pon(ev.clientX / z);
    const soltar = ev => {
      d.removeEventListener('pointermove', mover); d.removeEventListener('pointerup', soltar); root.classList.remove('arrastrando');
      const w = ev.clientX / z;
      try { localStorage.setItem('roobot.railW', w < 120 ? '' : String(Math.round(Math.max(MIN, Math.min(MAX, w))))); localStorage.setItem('roobot.railMini', w < 120 ? '1' : '0'); } catch(e){}
    };
    d.addEventListener('pointermove', mover); d.addEventListener('pointerup', soltar);
  });
  d.ondblclick = () => { root.classList.remove('rail-mini'); pon(null); try { localStorage.removeItem('roobot.railW'); localStorage.setItem('roobot.railMini', '0'); } catch(e){} dispatchEvent(new Event('resize')); };
})();
