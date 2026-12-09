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
  clearTimeout(RPPOLL);  $('.rp-in').style.display = ''; $('#rpTitle').textContent = 'Analizar una partida tuya';
  showQuizMode(false); showReplayMode(true);
  if (!RP) $('#resultCard').style.display = 'none';
  setStatus('Pega una repetición y pulsa «Analizar partida».');
}
async function startReplay(){
  const src = $('#rpSrc').value.trim();
  if (!src) { setStatus('⚠ Pega primero el enlace o el log de la repetición.'); return; }
  $('#rpGo').disabled = true; $('#resultCard').style.display = 'none'; $('#fieldCard').style.display = 'none';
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
