/* RooBot · historial de la barra lateral y arranque de la app. Los archivos de web/js se cargan en orden (ver index.html). */
async function loadHistory(){
  try {
    const h = await api('/api/history');
    const rp = h.repaso || {};
    let html = '';
    const rt = h.rating || {};
    if (rt.tactico) {
      const wk = x => x ? ` <em class="${x > 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${x} esta semana</em>` : '';
      html += `<div class="chip rt"><div class="big"><b>${rt.tactico.r}</b><span>rating</span></div>${wk(rt.tactico.week).trim()}</div>`;
    }
    $('#hist').innerHTML = html;
    $('#repasoCnt').textContent = rp.pendientes ? rp.pendientes : '';
    $('#repasoCnt').title = rp.total ? `${rp.pendientes} pendientes de ${rp.total} guardados` : '';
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
function addTeamForm(box){
  const f = box.querySelector('#eqAdd');
  if (!f) return;
  f.innerHTML = `<textarea id="eqSrc" rows="3" placeholder="Enlace de pokepast.es (https://pokepast.es/…) o el equipo en texto de Showdown"></textarea>
    <div class="row"><input id="eqName" placeholder="Nombre (opcional)" maxlength="80"><button class="btn primary" id="eqGo">Añadir</button><button class="btn" id="eqCancel">Cancelar</button></div>
    <div id="eqMsg" class="muted"></div>`;
  f.hidden = false; $('#eqSrc').focus();
  $('#eqCancel').onclick = () => { f.hidden = true; f.innerHTML = ''; };
  $('#eqGo').onclick = async () => {
    const msg = $('#eqMsg'); $('#eqGo').disabled = true; msg.className = 'muted'; msg.textContent = 'Descargando y comprobando el equipo…';
    try {
      const r = await api('/api/team/add', {source: $('#eqSrc').value, nombre: $('#eqName').value});
      fillTeams((await api('/api/teams')).teams);
      $('#team').value = r.path; try { localStorage.setItem('vgclab.team', r.path); } catch(e){}
      setStatus(`Equipo añadido: <b>${esc(r.name)}</b>${r.notas && r.notas.length ? ' · ' + esc(r.notas.join('; ')) : ''}`);
      showHome();
    } catch(e){ msg.className = 'bad'; msg.textContent = e.message || String(e); $('#eqGo').disabled = false; }
  };
}

async function init(){
  const {teams} = await api('/api/teams');
  const mine = $('#team'), riv = $('#rival');
  const saved = (()=>{ try { return localStorage.getItem('vgclab.team'); } catch(e){ return null; } })();
  fillTeams(teams);
  $('.brand').onclick = () => goNav('inicio');
  if (saved && teams.some(t=>t.path===saved)) mine.value = saved;
  mine.onchange = () => { try { localStorage.setItem('vgclab.team', mine.value); } catch(e){} };
  $('#newBtn').onclick = () => {
    if (SESSION && SESSION.active) return sessionNext();
    newExercise();
  };
  $('#rpGo').onclick = startReplay;
  $('#rival').addEventListener('change', () => { THREAT = null; });
  $('#log').addEventListener('click', e => {
    if (!e.target.closest('[data-unthreat]')) return;
    e.preventDefault(); THREAT = null; const p = e.target.closest('.threat'); if (p) p.remove();
    setStatus('Vuelves a rivales al azar.');
  });
  $('#planRefresh').onclick = () => startPlan(true);
  $('#planPrint').onclick = () => window.print();
  $('#planSheet').onclick = teamListPDF;
  const readFile = f => { const fr = new FileReader(); fr.onload = () => { $('#rpSrc').value = fr.result; setStatus(`Archivo cargado: ${esc(f.name)}. Pulsa «Analizar partida».`); }; fr.readAsText(f); };
  $('#rpFile').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); };
  const rin = document.querySelector('.rp-in');
  rin.addEventListener('dragover', e => { e.preventDefault(); rin.classList.add('drag'); });
  rin.addEventListener('dragleave', () => rin.classList.remove('drag'));
  rin.addEventListener('drop', e => { e.preventDefault(); rin.classList.remove('drag'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
  for (const b of document.querySelectorAll('#phaseSeg .tgl')) b.onclick = () => {
    b.blur(); PHASE = b.dataset.ph; try { localStorage.setItem('vgclab.fase', PHASE); } catch(e){}
    if (SESSION && SESSION.active) SESSION.awaiting = false;
    $('#kind').value = PHASE; newExercise();
  };
  $('#tabMine').onclick = () => { SHEET_TAB = 0; try { localStorage.setItem('vgclab.sheetTab', 0); } catch(e){} showPane('sheet'); };
  $('#tabFoe').onclick = () => { SHEET_TAB = 1; try { localStorage.setItem('vgclab.sheetTab', 1); } catch(e){} showPane('sheet'); };
  $('#tabLog').onclick = () => showPane('log');
  new MutationObserver(() => { if (PANE !== 'log') $('#tabLog').classList.add('unread'); }).observe($('#log'), {childList: true, subtree: true});
  for (const b of document.querySelectorAll('#rail .nav')) b.onclick = () => goNav(b.dataset.kind);

  loadHistory();
  showHome();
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
  init().catch(e => setStatus('⚠ No puedo hablar con el servidor de la app: '+esc(e.message)));
