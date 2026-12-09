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
  const sobra = document.documentElement.scrollHeight - innerHeight / z;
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
    <div class="mp-js">${g.partidas.map(juego).join('')}</div></div>`;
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
  catch(e){ box.innerHTML = `<div class="rv bad">⚠ ${esc(e.message)} <button class="btn sm" id="mpRetry">Reintentar</button></div>`; $('#mpRetry').onclick = () => drawMisPartidas(true); return; }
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
      ajustarLista();
      for (const el of $('#mpLista').querySelectorAll('.mp-eq[data-mons]')) for (const n of el.dataset.mons.split('|').filter(Boolean)) {
        const s = document.createElement('span'); s.className = 'hmon'; s.title = n; s.appendChild(iconImg(monFromName(n))); el.appendChild(s);
      }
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
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
}
async function analizarEnlaces(texto){
  try {
    const r = await api('/api/mis_partidas/enlaces', {team: $('#team').value, texto});
    const extra = [r.ya ? `${r.ya} ya ${r.ya === 1 ? 'estaba analizada' : 'estaban analizadas'}` : '', r.otras ? `${r.otras} de otra regulación` : ''].filter(Boolean).join(' · ');
    if (!r.total) { setStatus(`Nada nuevo que analizar${extra ? ': ' + extra : ''}.`); return; }
    $('#rpSrc').value = ''; $('#misPartidas').style.display = ''; $('#rpReport').innerHTML = '';
    setStatus(`Analizando ${r.total} ${r.total === 1 ? 'partida' : 'partidas'} seguidas${extra ? ' (' + extra + ')' : ''}: puedes seguir entrenando mientras.`);
    LOTE = r.id; drawMisPartidas(true);
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
}
function pollLote(){
  clearTimeout(LOTEPOLL);
  if (!LOTE) return;
  api('/api/mis_partidas/progress?id=' + LOTE).then(p => {
    const box = $('#mpLote');
    if (p.error && !p.total) { LOTE = null; if (box) box.innerHTML = `<div class="rv bad">⚠ ${esc(p.error)}</div>`; return; }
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
  if (!src) { setStatus('⚠ Pega primero el enlace o el log de la repetición.'); return; }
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
  } catch(e){ $('#rpReport').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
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
  const res = RP.won === true ? '🏆 Victoria' : RP.won === false ? 'Derrota' : 'Sin resultado';
  let h = `<div class="rp-head">${s.precision !== undefined ? `<div class="ring" style="--p:${s.precision};--c:${s.precision >= 85 ? 'var(--good)' : s.precision >= 65 ? 'var(--ok)' : 'var(--bad)'}"><span>${Math.round(s.precision)}</span></div>` : '<div class="ring" style="--p:0"><span>…</span></div>'}
    <div class="vt"><b>${esc(RP.ourName)} vs ${esc(RP.oppName)}</b><br><small class="muted">${res} · ${RP.total} turnos · precisión media${RP.usedOurFile ? '' : ' · tu equipo según la hoja de la repetición (SP estimados)'}${RP.openSheets ? '' : ' · sin hoja abierta del rival: sets estimados con lo que se vio'}</small></div>
    <div class="counts">${s.turnos !== undefined ? `<span>✓ ${s.buenas} buenas</span><span style="border-color:var(--ok)">?! ${s.imprecisiones} imprecisiones</span><span style="border-color:var(--bad)">✗ ${s.errores} errores</span>` : ''}</div></div>`;
  if (!p.ready) h += `<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div><div class="muted" style="font-size:11.5px;margin-top:4px">Analizando turno ${Math.min((p.done || 0) + 1, RP.total)} de ${RP.total}…</div>`;
  if (s.peor) h += `<div class="rv bad">El turno que más te costó: <b>turno ${s.peor.turn}</b> (pérdida ${s.peor.loss.toFixed(2)}). Jugaste «${esc(s.peor.mine)}»; lo mejor era «${esc(s.peor.best)}».</div>`;
  if (p.ready && s.guardados) h += `<div class="rv saved">📌 ${s.guardados} error${s.guardados > 1 ? 'es' : ''} guardado${s.guardados > 1 ? 's' : ''} en «Repasar mis errores».</div>`;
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
    $('#result').insertAdjacentHTML('afterbegin', `<div class="row" style="margin:0 0 10px"><button class="btn" id="rpPractice">🎯 Practicar este turno</button><span class="muted" style="font-size:12px">La posición al empezar el turno ${t.turn}, como ejercicio (modo realista).</span></div>`);
    $('#rpPractice').onclick = async () => {
      try { const r = await api('/api/replay/practice', {id: RP.id, idx: i}); showReplayMode(false); $('#kind').value = 'medio'; markNav('medio'); startPosition(r); }
      catch(e){ setStatus('⚠ ' + esc(e.message)); }
    };
    setStatus(`Turno ${t.turn}: la posición al empezar el turno y el análisis de lo que jugaste.`);
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
}

/* ---------------- revisar a la app: tú juzgas sus desacuerdos con jugadores fuertes ---------------- */
async function nextRevision(){
  if (BUSY) return;
  BUSY = true; $('#newBtn').disabled = true;  $('#resultCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
  setStatus('Reconstruyendo la posición del desacuerdo y analizándola…', true);
  overlay('<div class="ball spin"></div><b>Buscando un desacuerdo…</b><p>Una jugada de un jugador de 1500+ que la app marca como error.</p>');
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
    $('#result').insertAdjacentHTML('afterbegin', `<div class="rv" style="margin:0 0 12px">
      <p style="margin:0 0 6px"><b>¿Quién tiene razón?</b> <span class="muted" style="font-size:12px">· quedan ${v.pending} · <a href="${esc(v.url)}" target="_blank" rel="noopener">ver la repetición</a> (turno ${v.turn})${cats ? ' · ' + cats : ''}</span></p>
      <p style="margin:0 0 8px;font-size:13px">El jugador (${v.rating || '?'}) jugó <b>${esc(v.jugador)}</b>. La app prefiere <b>${esc(v.app)}</b> (pérdida ${(+v.loss).toFixed(2)}).</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn" data-v="jugador">👤 El jugador</button><button class="btn" data-v="app">🤖 La app</button>
        <button class="btn" data-v="ambas">🤝 Las dos valen</button><button class="btn" data-v="nose">❔ No lo sé</button></div>
      <textarea id="revNote" rows="2" placeholder="Opcional: por qué (p. ej. «la app no ve que el Intimidate cambia el cálculo»)" style="width:100%;margin-top:8px"></textarea></div>`);
    for (const b of document.querySelectorAll('#result [data-v]')) b.onclick = async () => {
      try {
        const a = await api('/api/revision/answer', {id: v.id, veredicto: b.dataset.v, nota: $('#revNote').value});
        const st = a.stats || {};
        setStatus(st.app_ok != null ? `Guardado. De los ${st.counts.jugador + st.counts.app + st.counts.ambas} desacuerdos que has juzgado, la app tenía razón en el ${st.app_ok} %.` : 'Guardado.');
        BUSY = false; nextRevision();
      } catch(e){ setStatus('⚠ ' + esc(e.message)); }
    };
    setStatus('Mira la posición, el análisis de la app y decide quién tiene razón.');
  } catch(e){
    overlay(`<div class="ball"></div><b>Nada que revisar</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ ' + esc(e.message));
  }
  BUSY = false; $('#newBtn').disabled = false;
}
