/* RooBot · analizar partidas reales y revisar a la app. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- análisis de partidas reales ---------------- */
let RP = null, RPPOLL = null;
function showReplayMode(on){
  $('#replayCard').style.display = on ? 'block' : 'none';
  if (on) {
    $('#quizCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
    $('#fieldCard').style.display = RP && RP.sel !== undefined ? '' : 'none';
    $('#tp').className = ''; $('#mons').style.display = '';
  } else { $('#controlsCard').style.display = ''; $('#fieldCard').style.display = ''; }
}
function enterReplay(){
  clearTimeout(RPPOLL);  $('.rp-in').style.display = ''; $('#rpTitle').textContent = 'Tus partidas';
  showQuizMode(false); showReplayMode(true);
  if (!RP) $('#resultCard').style.display = 'none';
  $('#misPartidas').style.display = '';
  setStatus('');
  drawMisPartidas(false);
}
/* tus partidas subidas a Showdown: se buscan solas por tu usuario y se analizan de golpe */
let MP = null, LOTE = null, LOTEPOLL = null;
const MPF = {f: 'todas', q: '', re: null, pegar: false};     // v54: filtro de la lista de partidas
/* v54: las partidas de un Bo3 (mismo rival, seguidas, Bo3) van juntas en una fila */
function agruparBo3(lista){
  const out = [];
  for (const p of lista) {
    const g = out[out.length - 1];
    if (p.bo3 && g && g.bo3 && g.partidas.length < 3 && g.rival.toLowerCase() === (p.rival || '').toLowerCase() && g.tMin - p.t < 50 * 60) {
      g.partidas.push(p); g.tMin = p.t;
    } else out.push({bo3: !!p.bo3, rival: p.rival || '', partidas: [p], tMin: p.t, t: p.t, fecha: p.fecha});
  }
  for (const g of out) {
    g.partidas.reverse();                       // de la primera a la última
    const res = g.partidas.map(x => x.gano ?? (x.resumen && x.resumen.resultado ? x.resumen.resultado === 'victoria' : null));
    g.res1 = res;
    const w = res.filter(x => x === true).length, l = res.filter(x => x === false).length;
    g.marcador = g.bo3 && g.partidas.length > 1 ? `${w}-${l}` : '';
    g.res = g.bo3 && g.partidas.length > 1 ? (w >= 2 ? 'g' : l >= 2 ? 'p' : w > l ? 'g' : l > w ? 'p' : '') : (res[0] === true ? 'g' : res[0] === false ? 'p' : '');
    g.equipo = (g.partidas.find(x => x.equipo && x.equipo.length) || {}).equipo || [];
  }
  return out;
}
/* la lista ocupa lo que quede de alto para que la página no tenga que bajar */
function ajustarLista(){
  const L = $('#mpLista'); if (!L) return;
  const z = typeof ZOOM === 'function' ? ZOOM() : 1;
  L.style.maxHeight = 'none';
  const sobra = sobraPagina();
  const alto = L.scrollHeight - Math.max(0, sobra) - 4;
  L.style.maxHeight = Math.max(110, alto) + 'px';
}
addEventListener('resize', () => requestAnimationFrame(ajustarLista));
function filaGrupo(g){
  const juego = (p, i) => {
    const r = p.resumen, gano = g.res1[i];
    const est = r ? `${r.precision != null ? `<b>${Math.round(r.precision)}</b>` : ''}${r.errores ? `<span class="bad"> · ${r.errores}✗</span>` : ''}` : (p.analizada ? '✓' : '<span class="nueva">nueva</span>');
    return `<a class="mp-g ${gano === true ? 'g' : gano === false ? 'p' : ''}" href="https://replay.pokemonshowdown.com/${esc(p.id)}" target="_blank" rel="noopener" title="Ver la partida ${i + 1} en Showdown">
      <i>${gano === true ? 'G' : gano === false ? 'P' : i + 1}</i>${est}</a>`;
  };
  const rating = (g.partidas.find(x => x.rating) || {}).rating;
  return `<div class="mp-row ${g.res}"><div class="mp-f"><b>${esc((g.fecha || '').slice(5, 10).split('-').reverse().join('/'))}</b><small>${esc((g.fecha || '').slice(11, 16))}</small></div>
    <div class="mp-r"><b>vs ${esc(g.rival)}</b><small>${g.bo3 ? 'Bo3' : 'Bo1'}${rating ? ' · ' + rating : ''}${g.partidas.some(x => x.privada || /pw$/.test(x.id)) ? ' · privada' : ''}</small></div>
    <div class="mp-eq" data-mons="${esc(g.equipo.join('|'))}"></div>
    <div class="mp-res">${g.marcador ? `<span class="mk ${g.res}">${g.marcador}</span>` : g.res ? `<span class="mk ${g.res}">${g.res === 'g' ? 'Victoria' : 'Derrota'}</span>` : ''}</div>
    <div class="mp-js">${g.partidas.map(juego).join('')}${g.partidas.some(x => x.analizada) ? `<button class="mp-inf" data-g="${esc(g.partidas.map(x => x.id).join(','))}" title="Errores clave y qué mejorar">Informe</button>` : ''}</div></div>`;
}
/* v55: el informe de una partida o de un Bo3: errores clave (turno, qué jugaste y qué era mejor, por qué), cómo jugaste
   cada fase y qué mejorar. Las analizadas antes de la v55 no lo tienen: se pueden volver a analizar sólo para sacarlo. */
function informeHTML(r, n, p){
  const inf = r && r.informe;
  const res = r && r.resultado === 'victoria' ? '<span class="mk g">Victoria</span>' : r && r.resultado === 'derrota' ? '<span class="mk p">Derrota</span>' : '';
  const prec = r && r.precision != null ? Math.round(r.precision) : null;
  let h = `<div class="inf-g"><div class="inf-cab"><b>${n ? 'Partida ' + n : 'La partida'}</b>${res}${prec != null ? `<span class="inf-prec" style="--c:${prec >= 85 ? 'var(--good)' : prec >= 65 ? 'var(--ok)' : 'var(--bad)'}">${prec}<small>precisión</small></span>` : ''}
    <a href="https://replay.pokemonshowdown.com/${esc(p.id)}" target="_blank" rel="noopener" class="lnk">Ver en Showdown ▸</a></div>`;
  if (!inf) return h + (r && r.peor ? `<div class="inf-clave"><div class="inf-e"><span class="inf-t">T${r.peor.turn}</span><div><div class="inf-j"><span class="mal">✗ ${jugadaHTML(r.peor.mine)}</span><span class="bien">✓ ${jugadaHTML(r.peor.best)}</span></div></div></div></div>` : '') + `<p class="muted">${r ? `${r.errores || 0} errores, ${r.imprecisiones || 0} imprecisiones.` : ''} El detalle sale cuando termine de prepararse.</p></div>`;
  if (inf.fases.length) h += `<div class="inf-fases">${inf.fases.map(f => `<div><span>${esc(f.nombre)}</span><div class="bar2"><i style="width:${f.puntos}%;background:${f.puntos >= 80 ? 'var(--good)' : f.puntos >= 60 ? 'var(--ok)' : 'var(--bad)'}"></i></div><b>${f.puntos}</b>${f.errores ? `<em>${f.errores} ✗</em>` : ''}</div>`).join('')}</div>`;
  h += inf.clave.length ? `<div class="inf-clave">${inf.clave.map(c => `<div class="inf-e ${c.tone}"><span class="inf-t">T${c.turn}</span><div>
      <div class="inf-j"><span class="mal">✗ ${jugadaHTML(c.mine)}</span><span class="bien">✓ ${jugadaHTML(c.best)}</span></div>
      ${c.por ? `<p>${textoJugadas(c.por)}</p>` : ''}${c.temas.length ? `<div class="inf-tem">${c.temas.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div></div>`).join('')}</div>`
    : '<p class="inf-ok">Sin errores claros: jugaste bien todos los turnos que se pudieron analizar.</p>';
  return h + '</div>';
}
async function verInforme(ids, yaPedido){
  const L = ids.map(id => MP.partidas.find(x => x.id === id)).filter(Boolean).sort((a, b) => a.t - b.t);
  if (!L.length) return;
  await especiesListas; await iconosListos;
  document.querySelectorAll('.sem-modal.inf').forEach(x => x.remove());
  // qué mejorar: el tema con más fallos sumando las partidas
  const temas = {};
  for (const p of L) for (const t of ((p.resumen || {}).informe || {}).temas || []) { const x = temas[t.label] || (temas[t.label] = {label: t.label, fallos: 0}); x.fallos += t.fallos; }
  const mej = L.map(p => ((p.resumen || {}).informe || {}).mejora).filter(Boolean);
  const top = Object.values(temas).sort((a, b) => b.fallos - a.fallos)[0];
  const consejo = top && (mej.find(m => m.tema === top.label) || {}).consejo;
  const faltan = L.filter(p => !(p.resumen && p.resumen.informe));
  const m = document.createElement('div'); m.className = 'sem-modal inf';
  m.innerHTML = `<div class="sem-card inf-card" role="dialog" aria-label="Informe de la partida"><button class="sem-x" aria-label="Cerrar">✕</button>
    <small>${esc((L[0].fecha || '').slice(0, 16))} · ${L.length > 1 ? 'Bo3' : 'partida'}</small>
    <h3 class="inf-h">vs ${esc(L[0].rival || '')} <span class="mp-eq">${(L.find(x => x.equipo) || {}).equipo ? L.find(x => x.equipo).equipo.map(n => pkIcon(n)).join('') : ''}</span></h3>
    ${faltan.length ? `<div class="inf-prep" id="infPrep"><span class="spin" style="display:inline-block"></span><div><b>Preparando el informe…</b><small id="infPaso">Repasando ${faltan.length === 1 ? 'la partida' : `las ${faltan.length} partidas`} turno a turno para ver dónde fallaste (1-2 minutos por partida).</small><div class="prog"><i id="infBar" style="width:2%"></i></div></div></div>` : ''}
    ${top ? `<div class="inf-mejora">${ic('diana')}<div><b>Lo que más te costó: ${esc(top.label)}</b> (${top.fallos} ${top.fallos === 1 ? 'fallo' : 'fallos'})${consejo ? `<p>${esc(consejo)}</p>` : ''}</div></div>` : ''}
    ${L.map((p, i) => informeHTML(p.resumen, L.length > 1 ? i + 1 : 0, p)).join('')}</div>`;
  let vivo = true;
  const cerrar = () => { vivo = false; m.remove(); };
  m.onclick = e => { if (e.target === m) cerrar(); };
  m.querySelector('.sem-x').onclick = cerrar;
  document.body.appendChild(m);
  if (!faltan.length || yaPedido === 'fallo') return;
  // las analizadas antes del informe: se vuelven a analizar solas (sin repetir sus errores en el repaso)
  try {
    const r = await api('/api/mis_partidas/analizar', {team: $('#team').value, ids: faltan.map(p => p.id), informe: true});
    const poll = async () => {
      if (!vivo) return;
      try {
        const p = await api('/api/mis_partidas/progress?id=' + r.id);
        if (!vivo) return;
        const tot = (p.total || 1), paso = p.paso || {i: 0, n: 1};
        const pct = Math.min(99, 100 * (p.done + (p.ready ? 0 : paso.i / (paso.n || 1))) / tot);
        const bar = $('#infBar'), txt = $('#infPaso');
        if (bar) bar.style.width = pct.toFixed(0) + '%';
        if (txt && !p.ready) txt.textContent = `Partida ${Math.min(p.done + 1, tot)} de ${tot} · turno ${paso.i} de ${paso.n}`;
        if (!p.ready) return setTimeout(poll, 1500);
        MP = await api('/api/mis_partidas');
        const aun = ids.map(id => MP.partidas.find(x => x.id === id)).filter(x => x && !(x.resumen && x.resumen.informe));
        verInforme(ids, aun.length ? (yaPedido ? 'fallo' : true) : true);
        if ($('#mpLista')) drawMisPartidas(false);
      } catch(e){ setTimeout(poll, 3000); }
    };
    poll();
  } catch(e){ const pr = $('#infPrep'); if (pr) pr.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}
async function drawMisPartidas(refrescar){
  const box = $('#misPartidas');
  let aj = {showdown: []};
  try { aj = await api('/api/ajustes'); } catch(e){}
  if (!aj.showdown.length) {
    box.innerHTML = `<div class="mp-user"><b>Tu usuario de Showdown</b><span class="muted">para traer tus partidas solas</span>
      <div class="row"><input id="mpUser" placeholder="p. ej. xroob (varios, separados por comas)"><button class="btn primary" id="mpSave">Guardar</button></div></div>`;
    $('#mpSave').onclick = async () => { await api('/api/ajustes', {showdown: $('#mpUser').value}); drawMisPartidas(true); };
    return;
  }
  if (!LOTE) box.innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Buscando tus partidas en Showdown…</div>';
  try { MP = await api('/api/mis_partidas' + (refrescar ? '?refrescar=1' : '')); }
  catch(e){ box.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)} <button class="btn sm" id="mpRetry">Reintentar</button></div>`; $('#mpRetry').onclick = () => drawMisPartidas(true); return; }
  const grupos = agruparBo3(MP.partidas);
  box.innerHTML = `<div class="mp-head"><div><b>Tus partidas de Showdown</b> <span class="muted">(${esc(MP.users.join(', '))} · <a href="#" id="mpChange">cambiar</a>)</span></div>
      <div class="row">${MP.nuevas ? `<button class="btn primary" id="mpGo">Analizar ${MP.nuevas === 1 ? 'la nueva' : (MP.nuevas > 25 ? `25 de las ${MP.nuevas} nuevas` : `las ${MP.nuevas} nuevas`)}</button>` : '<span class="good">✓ Al día</span>'}
      <button class="btn" id="mpRefresh">↻ Buscar</button></div></div>
    <div id="mpLote"></div>` +
    (MP.partidas.length ? `<div class="mp-fil"><div class="seg" id="mpSeg">${[['todas', 'Todas'], ['g', 'Victorias'], ['p', 'Derrotas'], ['nuevas', 'Sin analizar']].map(([k, t]) => `<button data-f="${k}" class="${MPF.f === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <input id="mpBus" placeholder="Pokémon del rival…" value="${esc(MPF.q)}"><span class="muted" id="mpCuenta"></span></div>
      <div class="mp-lista" id="mpLista"></div>`
      : `<p class="muted">No encuentro partidas públicas tuyas de ${esc(REG_NOMBRE())} en Showdown. Si son privadas («Don't allow spectators» marcado), pega aquí abajo sus enlaces, todos juntos.</p>`) +
    `<h4 class="mp-or${MP.partidas.length ? ' plegable' : ''}" id="mpOr">${MP.partidas.length ? (MPF.pegar ? '▾ ' : '▸ ') : ''}O pega enlaces de repeticiones (también privadas, varios a la vez)</h4>`;
  const rpIn = $('.rp-in');
  if (rpIn) rpIn.style.display = !MP.partidas.length || MPF.pegar ? '' : 'none';
  if (MP.partidas.length) $('#mpOr').onclick = () => { MPF.pegar = !MPF.pegar; drawMisPartidas(false); };
  if (MP.partidas.length) {
    const pinta = () => {
      const q = MPF.q.trim().toLowerCase();
      const vis = grupos.filter(g => (MPF.f === 'todas' || (MPF.f === 'g' && g.res === 'g') || (MPF.f === 'p' && g.res === 'p') || (MPF.f === 'nuevas' && g.partidas.some(x => !x.analizada)))
        && (!q || g.equipo.some(n => n.toLowerCase().includes(q)) || g.rival.toLowerCase().includes(q)));
      $('#mpLista').innerHTML = vis.slice(0, 60).map(filaGrupo).join('') || '<p class="muted" style="padding:10px">Ninguna partida con ese filtro.</p>';
      $('#mpCuenta').textContent = `${vis.length} ${vis.length === 1 ? 'enfrentamiento' : 'enfrentamientos'}`;
      for (const b of $('#mpLista').querySelectorAll('.mp-inf')) b.onclick = () => verInforme(b.dataset.g.split(','));
      ajustarLista();
      for (const el of $('#mpLista').querySelectorAll('.mp-eq[data-mons]')) el.innerHTML = el.dataset.mons.split('|').filter(Boolean).map(n => pkIcon(n)).join('');
    };
    for (const b of box.querySelectorAll('#mpSeg [data-f]')) b.onclick = () => { MPF.f = b.dataset.f; for (const x of box.querySelectorAll('#mpSeg [data-f]')) x.classList.toggle('on', x === b); pinta(); };
    $('#mpBus').oninput = e => { MPF.q = e.target.value; pinta(); };
    pinta();
    // los equipos y resultados se van rellenando en segundo plano: se repinta un par de veces
    if (MP.partidas.some(x => !x.equipo) && !MPF.re) { MPF.re = setTimeout(() => { MPF.re = null; if ($('#mpLista')) drawMisPartidas(false); }, 8000); }
  }
  $('#mpChange').onclick = e => { e.preventDefault(); api('/api/ajustes', {showdown: []}).then(() => drawMisPartidas(true)); };
  $('#mpRefresh').onclick = () => drawMisPartidas(true);
  if ($('#mpGo')) $('#mpGo').onclick = analizarNuevas;
  if (LOTE) pollLote();
}
const REG_NOMBRE = () => ((document.querySelector('.brand small') || {}).textContent || '').replace(/^.*·\s*/, '');
async function analizarNuevas(){
  try {
    const r = await api('/api/mis_partidas/analizar', {team: $('#team').value});
    if (!r.total) { setStatus('No hay partidas nuevas.'); return; }
    LOTE = r.id; if ($('#mpGo')) $('#mpGo').disabled = true; pollLote();
  } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
}
async function analizarEnlaces(texto){
  try {
    const r = await api('/api/mis_partidas/enlaces', {team: $('#team').value, texto});
    const extra = [r.ya ? `${r.ya} ya ${r.ya === 1 ? 'estaba analizada' : 'estaban analizadas'}` : '', r.otras ? `${r.otras} de otra regulación` : ''].filter(Boolean).join(' · ');
    if (!r.total) { setStatus(`Nada nuevo que analizar${extra ? ': ' + extra : ''}.`); return; }
    $('#rpSrc').value = ''; $('#misPartidas').style.display = ''; $('#rpReport').innerHTML = '';
    setStatus(`Analizando ${r.total} ${r.total === 1 ? 'partida' : 'partidas'} seguidas${extra ? ' (' + extra + ')' : ''}: puedes seguir entrenando mientras.`);
    LOTE = r.id; drawMisPartidas(true);
  } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
}
function pollLote(){
  clearTimeout(LOTEPOLL);
  if (!LOTE) return;
  api('/api/mis_partidas/progress?id=' + LOTE).then(p => {
    const box = $('#mpLote');
    if (p.error && !p.total) { LOTE = null; if (box) box.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(p.error)}</div>`; return; }
    if (box) box.innerHTML = p.ready ? '' : `<div class="mp-prog">Analizando ${p.done + 1} de ${p.total}${p.actual ? ` (vs ${esc(p.actual.rival)})` : ''}… puedes seguir entrenando mientras.
      <div class="prog"><i style="width:${100 * p.done / (p.total || 1)}%"></i></div></div>`;
    if (!p.ready) { LOTEPOLL = setTimeout(pollLote, 2500); return; }
    LOTE = null;
    const errores = p.hechas.reduce((a, h) => a + ((h.resumen || {}).errores || 0), 0);
    setStatus(`Analizadas ${p.hechas.length} ${p.hechas.length === 1 ? 'partida' : 'partidas'}: ${errores ? `${errores} ${errores === 1 ? 'error nuevo' : 'errores nuevos'} para repasar` : 'sin errores nuevos'}.`);
    loadHistory();
    if ($('#replayCard').style.display === 'block') drawMisPartidas(false);
    else if (document.body.classList.contains('home')) showHome();
  }).catch(() => { LOTEPOLL = setTimeout(pollLote, 4000); });
}
async function startReplay(){
  const src = $('#rpSrc').value.trim();
  if (!src) { setStatus(ic('alerta') + ' Pega primero el enlace o el log de la repetición.'); return; }
  // v54: varios enlaces a la vez (p. ej. las 3 partidas de un Bo3 privado): se analizan seguidas y salen en tu lista
  const nEnlaces = new Set((src.match(/gen\d+[a-z0-9]+-\d{5,}/gi) || []).map(x => x.toLowerCase())).size;
  if (nEnlaces > 1) return analizarEnlaces(src);
  $('#rpGo').disabled = true; $('#resultCard').style.display = 'none'; $('#fieldCard').style.display = 'none'; $('#misPartidas').style.display = 'none';
  $('#rpReport').innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Leyendo la repetición…</div>';
  try {
    RP = await api('/api/replay/start', {source: src, team: $('#team').value, side: $('#rpSide').value});
    RP.prog = {turns: [], done: 0, total: RP.total};
    if (RP.sheets) { SHEETS = RP.sheets; POS = null; drawSheet(); }
    drawReplay(); pollReplay();
    setStatus('Analizando cada turno en segundo plano: puedes abrir los que ya estén listos.');
  } catch(e){ $('#rpReport').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
  $('#rpGo').disabled = false;
}
function pollReplay(){
  clearTimeout(RPPOLL);
  if (!RP) return;
  const id = RP.id;
  api('/api/replay/progress?id=' + id).then(p => {
    if (!RP || RP.id !== id) return;
    RP.prog = p; drawReplay();
    if (!p.ready) RPPOLL = setTimeout(pollReplay, 1500);
    else { setStatus(`Análisis terminado: precisión ${p.summary.precision ?? '–'}. Pulsa un turno para verlo.`); loadHistory(); }
  }).catch(() => { RPPOLL = setTimeout(pollReplay, 2500); });
}
function drawReplay(){
  const p = RP.prog || {}, s = p.summary || {};
  const res = RP.won === true ? `${ic('trofeo')} Victoria` : RP.won === false ? 'Derrota' : 'Sin resultado';
  let h = `<div class="rp-head">${s.precision !== undefined ? `<div class="ring" style="--p:${s.precision};--c:${s.precision >= 85 ? 'var(--good)' : s.precision >= 65 ? 'var(--ok)' : 'var(--bad)'}"><span>${Math.round(s.precision)}</span></div>` : '<div class="ring" style="--p:0"><span>…</span></div>'}
    <div class="vt"><b>${esc(RP.ourName)} vs ${esc(RP.oppName)}</b><br><small class="muted">${res} · ${RP.total} turnos · precisión media${RP.usedOurFile ? '' : ' · tu equipo según la hoja de la repetición (SP estimados)'}${RP.openSheets ? '' : ' · sin hoja abierta del rival: sets estimados con lo que se vio'}</small></div>
    <div class="counts">${s.turnos !== undefined ? `<span>✓ ${s.buenas} buenas</span><span style="border-color:var(--ok)">?! ${s.imprecisiones} imprecisiones</span><span style="border-color:var(--bad)">✗ ${s.errores} errores</span>` : ''}</div></div>`;
  if (!p.ready) h += `<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div><div class="muted" style="font-size:11.5px;margin-top:4px">Analizando turno ${Math.min((p.done || 0) + 1, RP.total)} de ${RP.total}…</div>`;
  if (s.peor) h += `<div class="rv bad">El turno que más te costó: <b>turno ${s.peor.turn}</b> (pérdida ${s.peor.loss.toFixed(2)}). Jugaste «${esc(s.peor.mine)}»; lo mejor era «${esc(s.peor.best)}».</div>`;
  if (p.ready && s.informe) {
    const inf = s.informe;
    if (inf.mejora) h += `<div class="inf-mejora">${ic('diana')}<div><b>Lo que más te costó: ${esc(inf.mejora.tema)}</b> (${inf.mejora.fallos} ${inf.mejora.fallos === 1 ? 'fallo' : 'fallos'})${inf.mejora.consejo ? `<p>${esc(inf.mejora.consejo)}</p>` : ''}</div></div>`;
    if (inf.fases.length) h += `<div class="inf-fases">${inf.fases.map(f => `<div><span>${esc(f.nombre)}</span><div class="bar2"><i style="width:${f.puntos}%;background:${f.puntos >= 80 ? 'var(--good)' : f.puntos >= 60 ? 'var(--ok)' : 'var(--bad)'}"></i></div><b>${f.puntos}</b>${f.errores ? `<em>${f.errores} ✗</em>` : ''}</div>`).join('')}</div>`;
  }
  if (p.ready && s.guardados) h += `<div class="rv saved">${ic('chincheta')} ${s.guardados} error${s.guardados > 1 ? 'es' : ''} guardado${s.guardados > 1 ? 's' : ''} en «Repasar mis errores».</div>`;
  h += '<div class="rp-turns">';
  RP.turns.forEach((t, i) => {
    const a = (p.turns || [])[i];
    const ic = !a ? '<span class="spin" style="display:inline-block;width:10px;height:10px"></span>' : a.skipped ? '·' : a.tone === 'good' ? '✓' : a.tone === 'ok' ? '?!' : '✗';
    const cls = !a ? '' : a.skipped ? 'skip' : a.tone;
    const label = a && !a.skipped ? a.mine : (a && a.skipped ? (t.label || '') : (t.label || t.reason || ''));
    const title = a && a.skipped ? a.reason : (a && a.partial ? 'Evaluado en parte: ' + t.reason : '');
    h += `<button class="rp-t ${cls} ${RP.sel === i ? 'sel' : ''}" data-i="${i}" title="${esc(title)}"><span>T${t.turn}</span><span class="ic">${ic}</span><span class="pts">${a && !a.skipped ? a.points : ''}</span>
      <span class="lb">${esc(label)}${a && a.partial ? ' <span class="muted">(parcial)</span>' : ''}${a && a.skipped ? ` <span class="muted">— ${esc(a.reason)}</span>` : ''}</span><span class="loss">${a && !a.skipped ? '−' + a.loss.toFixed(2) : ''}</span></button>`;
  });
  h += '</div>';
  $('#rpReport').innerHTML = h;
  for (const b of document.querySelectorAll('.rp-t')) {
    const i = +b.dataset.i, a = (p.turns || [])[i];
    if (a && !a.skipped) b.onclick = () => openReplayTurn(i);
  }
}
async function openReplayTurn(i){
  RP.sel = i; drawReplay();
  setStatus('<span class="spin"></span>Cargando el turno…', true);
  try {
    const t = await api('/api/replay/turn', {id: RP.id, idx: i});
    POS = Object.assign({}, t, {review: null}); TP = null;
    $('#fieldCard').style.display = '';
    overlay(null);
    drawField();
    SHEETS = t.sheets; drawSheet();
    $('#log').innerHTML = `<p class="turn">Partida · turno ${t.turn}</p><p>Jugaste: <b>${esc(t.mine)}</b></p>` + fakeOutNote();
    showResult(Object.assign({}, t, {seconds: undefined}));
    $('#result').insertAdjacentHTML('afterbegin', `<div class="row" style="margin:0 0 10px"><button class="btn" id="rpPractice">${ic('diana')} Practicar este turno</button><span class="muted" style="font-size:12px">La posición al empezar el turno ${t.turn}, como ejercicio (modo realista).</span></div>`);
    $('#rpPractice').onclick = async () => {
      try { const r = await api('/api/replay/practice', {id: RP.id, idx: i}); showReplayMode(false); $('#kind').value = 'medio'; markNav('medio'); startPosition(r); }
      catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
    };
    setStatus(`Turno ${t.turn}: la posición al empezar el turno y el análisis de lo que jugaste.`);
  } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
}

/* ---------------- revisar a la app: tú juzgas sus desacuerdos con jugadores fuertes ---------------- */
/* v64: dos fuentes: «Mis dudas» (lo que marcaste con «No me convence») y los desacuerdos con jugadores fuertes */
let REV_FUENTE = null, DUDAS_N = 0;
function fuentesHTML(){
  return `<div class="seg rv-f" style="margin:0 0 10px"><button data-f="dudas" class="${REV_FUENTE === 'dudas' ? 'on' : ''}">${ic('duda')} Mis dudas${DUDAS_N ? ` (${DUDAS_N})` : ''}</button>` +
    `<button data-f="banco" class="${REV_FUENTE === 'banco' ? 'on' : ''}">${ic('persona')} Jugadores fuertes</button></div>`;
}
function cableaFuentes(root){
  for (const b of (root || document).querySelectorAll('.rv-f [data-f]')) b.onclick = () => {
    if (BUSY || b.dataset.f === REV_FUENTE) return;
    REV_FUENTE = b.dataset.f; nextRevision();
  };
}
async function nextRevision(){
  if (BUSY) return;
  try { DUDAS_N = (await api('/api/dudas')).pendientes || 0; } catch(e){ DUDAS_N = 0; }
  if (REV_FUENTE === null) REV_FUENTE = DUDAS_N ? 'dudas' : 'banco';
  if (REV_FUENTE === 'dudas') return nextDuda();
  BUSY = true; $('#newBtn').disabled = true;  $('#resultCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
  setStatus('Reconstruyendo la posición del desacuerdo y analizándola…', true);
  overlay('<div class="ball spin"></div><b>Buscando un desacuerdo…</b><p>Una jugada de un jugador fuerte que la app marca como error.</p>');
  try {
    const r = await api('/api/revision/next', {});
    POS = Object.assign({}, r, {review: null}); TP = null;
    $('#fieldCard').style.display = '';
    overlay(null);
    drawField();
    SHEETS = r.sheets; drawSheet();
    const v = r.rev;
    $('#log').innerHTML = `<p class="turn">Revisión · turno ${v.turn}</p><p><b>${esc(v.player || '')}</b> (${v.rating || '?'}) jugó: <b>${esc(v.jugador)}</b></p>` + fakeOutNote();
    showResult(Object.assign({}, r, {seconds: undefined}));
    const cats = (v.cats || []).map(c => esc(c.label)).join(' · ');
    $('#result').insertAdjacentHTML('afterbegin', `<div class="rv" style="margin:0 0 12px">${fuentesHTML()}
      <p style="margin:0 0 6px"><b>¿Quién tiene razón?</b> <span class="muted" style="font-size:12px">· quedan ${v.pending} · <a href="${esc(v.url)}" target="_blank" rel="noopener">ver la repetición</a> (turno ${v.turn})${cats ? ' · ' + cats : ''}</span></p>
      <p style="margin:0 0 8px;font-size:13px">El jugador (${v.rating || '?'}) jugó <b>${esc(v.jugador)}</b>. La app prefiere <b>${esc(v.app)}</b> (pérdida ${(+v.loss).toFixed(2)}).</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn" data-v="jugador">${ic('persona')} El jugador</button><button class="btn" data-v="app">${ic('robot')} La app</button>
        <button class="btn" data-v="ambas">${ic('dos')} Las dos valen</button><button class="btn" data-v="nose">${ic('duda')} No lo sé</button></div>
      <textarea id="revNote" rows="2" placeholder="Opcional: por qué (p. ej. «la app no ve que el Intimidate cambia el cálculo»)" style="width:100%;margin-top:8px"></textarea></div>`);
    cableaFuentes($('#result'));
    for (const b of document.querySelectorAll('#result [data-v]')) b.onclick = async () => {
      try {
        const a = await api('/api/revision/answer', {id: v.id, veredicto: b.dataset.v, nota: $('#revNote').value});
        const st = a.stats || {};
        setStatus(st.app_ok != null ? `Guardado. De los ${st.counts.jugador + st.counts.app + st.counts.ambas} desacuerdos que has juzgado, la app tenía razón en el ${st.app_ok} %.` : 'Guardado.');
        BUSY = false; nextRevision();
      } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
    };
    setStatus('Mira la posición, el análisis de la app y decide quién tiene razón.');
  } catch(e){
    overlay(`<div class="ball"></div><b>Nada que revisar</b><p>${esc(e.message)}</p>${fuentesHTML()}`); cableaFuentes($('#overlay'));
    setStatus(ic('alerta') + ' ' + esc(e.message));
  }
  BUSY = false; $('#newBtn').disabled = false;
}
/* v64: «Mis dudas»: la posición vuelve a analizarse más a fondo y tú decides quién tenía razón */
async function nextDuda(){
  BUSY = true; $('#newBtn').disabled = true; $('#resultCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
  setStatus('Analizando tu duda más a fondo: el doble de sets posibles del rival y de tiradas, y mirando dos turnos…', true);
  overlay('<div class="ball spin"></div><b>Analizando a fondo…</b><p>Tarda más que un ejercicio normal (hasta medio minuto o algo más).</p>');
  try {
    const r = await api('/api/dudas/next', {});
    const d = r.duda;
    POS = Object.assign({}, r, {review: null, duda: d}); TP = null;
    $('#fieldCard').style.display = '';
    overlay(null);
    drawField();
    SHEETS = r.sheets; drawSheet();
    $('#log').innerHTML = `<p class="turn">Mis dudas · ${esc(d.fecha)}</p><p>Jugaste: <b>${esc(d.eleccion)}</b></p>` + fakeOutNote();
    showResult(Object.assign({}, r, {seconds: undefined}));
    const f = d.fondo || {}, t1 = f.un_turno, t2 = f.dos_turnos;
    const linea = (t, n) => t ? `<li><b>${n}:</b> <span class="vbadge ${t.tone}" style="font-size:11px;padding:1px 7px">${esc(t.verdict.split(':')[0])}</span>` +
      (t.best && t.best !== d.eleccion ? ` · prefiere <b>${esc(t.best)}</b>` : ' · tu jugada es la mejor') + '</li>' : '';
    $('#result').insertAdjacentHTML('afterbegin', `<div class="rv" style="margin:0 0 12px">${fuentesHTML()}
      <p style="margin:0 0 6px"><b>¿Quién tiene razón?</b> <span class="muted" style="font-size:12px">· quedan ${d.pendientes}${d.nota ? ' · tu nota: «' + esc(d.nota) + '»' : ''}</span></p>
      <p style="margin:0 0 6px;font-size:13px">Jugaste <b>${esc(d.eleccion)}</b>. ${d.tone === 'good' ? `Entonces la app la dio por <b>${esc(d.veredicto.split(':')[0])}</b>${d.mejor && d.mejor !== d.eleccion ? ` (su favorita era <b>${esc(d.mejor)}</b>)` : ''}` : `Entonces la app dijo <b>${esc(d.veredicto.split(':')[0])}</b>${d.mejor && d.mejor !== d.eleccion ? ` y prefería <b>${esc(d.mejor)}</b>` : ''}`}.</p>
      <p style="margin:0 0 4px;font-size:13px">Mirándola más a fondo:</p><ul style="margin:0 0 8px;padding-left:18px;font-size:13px">${linea(t1, r.endgame ? 'Hasta el final' : 'Un turno')}${linea(t2, 'Dos turnos')}${!t2 && r.endgame ? '<li class="muted">Es un final: está calculado hasta el último turno.</li>' : ''}</ul>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn" data-j="yo">${ic('persona')} Yo</button><button class="btn" data-j="app">${ic('robot')} La app</button>
        <button class="btn" data-j="ambas">${ic('dos')} Las dos valen</button><button class="btn" data-j="nose">${ic('duda')} No lo sé</button></div>
      <textarea id="revNote" rows="2" placeholder="Opcional: por qué (p. ej. «el Protect me deja usar Viento Afín sin riesgo»)" style="width:100%;margin-top:8px"></textarea>
      <p class="muted" style="margin:6px 0 0;font-size:12px">Si te das la razón (o valen las dos), sale de «Repasar errores». El rating no cambia.</p></div>`);
    cableaFuentes($('#result'));
    for (const b of document.querySelectorAll('#result [data-j]')) b.onclick = async () => {
      try {
        const a = await api('/api/dudas/answer', {id: d.id, pid: d.pid, juicio: b.dataset.j, nota: $('#revNote').value});
        const st = a.stats || {};
        setStatus('Guardado.' + (a.quitado_de_repaso ? ' La he quitado de «Repasar errores».' : '') +
          (st.pendientes ? ` Te quedan ${st.pendientes}.` : ' No te quedan dudas.'));
        BUSY = false;
        if (st.pendientes) nextDuda(); else { REV_FUENTE = 'banco'; nextRevision(); }
      } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
    };
    setStatus('Mira la posición y el análisis a fondo, y decide quién tenía razón.');
  } catch(e){
    overlay(`<div class="ball"></div><b>Sin dudas pendientes</b><p>${esc(e.message)}</p>${fuentesHTML()}`); cableaFuentes($('#overlay'));
    setStatus(ic('alerta') + ' ' + esc(e.message));
  }
  BUSY = false; $('#newBtn').disabled = false;
}
