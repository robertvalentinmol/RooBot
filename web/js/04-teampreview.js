/* RooBot · team preview y la hoja del equipo (columna del registro). Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- modo team preview ---------------- */
let TP = null, POLL = null;
async function newPreview(){
  BUSY = true; $('#newBtn').disabled = true; $('#resultCard').style.display='none';
  setStatus('Preparando el team preview…', true);
  overlay('<div class="ball spin"></div><b>Preparando el team preview…</b><p>Calculando qué leads suele sacar el rival.</p>');
  try {
    startPreview(await api('/api/preview_new', {team:$('#team').value, rival: rivalFor(), realistic: OPT.realistic}));
  } catch(e){
    overlay(`<div class="ball"></div><b>No se pudo preparar</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ '+esc(e.message)); BUSY=false;
  }
  $('#newBtn').disabled = false;
}
function startPreview(r){
  TP = r;
  SHEETS = {ours: TP.ours, theirs: TP.theirs}; POS = null; drawSheet();
  Object.assign(TP, {sel:[], done:0, ready:false, result:null});
  $('#mons').innerHTML=''; $('#mons').style.display='none'; $('#fieldinfo').innerHTML='';
  $('#teambar').className=''; $('#kindbadge').textContent='';
  $('#resultCard').style.display='none';
  drawTP(); overlay(null); BUSY = false; drawTPControls();
  const b3 = TP.bo3;
  $('#log').innerHTML = `<p class="turn">Team preview${b3 ? ` · partida ${b3.juego} del Bo3` : ''} · vs ${esc(TP.rival)}</p>${flagsHTML(TP)}` + reviewIntro(TP.review) +
    (b3 ? b3.historial.map(x => `<p class="bo3h">Partida ${x.juego}: abrió con <b>${esc(x.lead.join(' + '))}</b>, atrás ${esc(x.atras.join(' y '))}.</p>`).join('') +
      '<p class="dim">Es lo más probable que repita, pero puede cambiar.</p>' : '') +
    `<p class="dim">Pasa el ratón por un Pokémon para ver su hoja.</p>`;
  setStatus(b3 ? `Partida ${b3.juego}: elige tus 4 sabiendo lo que trajo.` : 'Elige tus 4: los 2 primeros salen de lead.');
  relojStart('tp', tpTimeout);
  pollTP();
}
function pollTP(){
  clearTimeout(POLL);
  if (!TP || TP.ready) return;
  const id = TP.id;
  api('/api/preview_progress?id='+id).then(p => {
    if (!TP || TP.id !== id) return;
    TP.done = p.done; TP.ready = !!p.ready; updateProg();
    if (!TP.ready) POLL = setTimeout(pollTP, 1000);
  }).catch(() => { POLL = setTimeout(pollTP, 2000); });
}
function drawTP(){
  const tp = $('#tp'); tp.className = 'on'; tp.innerHTML = '';
  tp.insertAdjacentHTML('beforeend', `<span class="tplbl foe">Equipo rival · ${esc(TP.rival)}</span><span class="tplbl me">Tu equipo · ${TP.result?'resultado':'elige 4 (2 de lead)'}</span>`);
  for (const [key, list] of [['foe', TP.theirs], ['me', TP.ours]]) {
    const row = document.createElement('div'); row.className = 'tprow ' + key;
    list.forEach((m, i) => {
      const c = document.createElement('div'); c.className = 'tpc';
      const sp = document.createElement('div'); sp.className = 'sp'; sp.appendChild(spriteImg(m, false)); c.appendChild(sp);
      c.insertAdjacentHTML('beforeend', `<div class="n">${esc(m.name)}</div><div class="ty">${m.types.map(t=>`<img src="${SD}types/${t}.png" alt="${t}" onerror="this.replaceWith('${t} ')">`).join('')}</div><div class="it">${esc(m.item||'')}</div>`);
      if (key === 'me') {
        const k = TP.sel.indexOf(i);
        const bk = TP.result ? TP.result.best.indexOf(i) : -1;
        const role = n => n < 2 ? `Lead ${n + 1}` : 'Atrás';
        if (k >= 0) { c.classList.add('sel'); c.insertAdjacentHTML('beforeend', `<span class="badge n">${role(k)}${bk >= 0 ? ' ★' : ''}</span>`); }
        else if (bk >= 0) { c.classList.add('bestc'); c.insertAdjacentHTML('beforeend', `<span class="badge best">★ ${TP.result.full ? (bk < 2 ? 'Mejor lead' : 'Mejor atrás') : 'Mejor lead'}</span>`); }
        if (!TP.result) c.onclick = () => toggleTP(i);
      } else if (TP.result) {
        const p = TP.result.rivalLeads.reduce((a, r) => a + (r.pair.includes(i) ? r.p : 0), 0);
        if (p >= 0.05) c.insertAdjacentHTML('beforeend', `<span class="badge p">lead ${Math.round(p*100)} %</span>`);
      }
      c.onmousemove = e => showTip(e, m, key === 'me'); c.onmouseleave = hideTip;
      row.appendChild(c);
    });
    tp.appendChild(row);
  }
}
function toggleTP(i){
  if (TP.result || BUSY) return;
  const k = TP.sel.indexOf(i);
  if (k >= 0) TP.sel.splice(k, 1); else if (TP.sel.length < 4) TP.sel.push(i);
  drawTP(); drawTPControls();
}
function drawTPControls(){
  const c = $('#controls'); c.innerHTML = '';
  const box = document.createElement('div'); box.className = 'slot';
  box.innerHTML = `<div class="slot-h"><h3>Elige tus <em>4</em>: los 2 primeros salen de lead</h3></div>` +
    (TP.bo3 ? TP.bo3.historial.map(x => `<p class="bo3h">Partida ${x.juego}: abrió con <b>${esc(x.lead.join(' + '))}</b>, atrás ${esc(x.atras.join(' y '))}.</p>`).join('') : '');
  const chips = document.createElement('div'); chips.className = 'pickchips';
  for (let k = 0; k < 4; k++) {
    const i = TP.sel[k];
    if (i === undefined) { chips.insertAdjacentHTML('beforeend', `<span class="pickchip empty">${k < 2 ? 'Lead ' + (k + 1) : 'Atrás'}</span>`); continue; }
    const ch = document.createElement('span'); ch.className = 'pickchip'; ch.appendChild(iconImg(TP.ours[i])); ch.append(TP.ours[i].name); chips.appendChild(ch);
  }
  box.appendChild(chips);
  box.insertAdjacentHTML('beforeend', '<div class="prog"><i id="tpprog" style="width:0"></i></div>');
  c.appendChild(box);
  const sum = document.createElement('div'); sum.id = 'summary';
  const ready = TP.sel.length === 4;
  const nmz = a => a.map(i => TP.ours[i].name).join(' + ');
  sum.innerHTML = TP.sel.length ? `<span class="lab">Lead</span> <b>${esc(nmz(TP.sel.slice(0, 2)))}</b>${TP.sel.length > 2 ? ` · <span class="lab">Atrás</span> <b>${esc(nmz(TP.sel.slice(2)))}</b>` : ''}`
                                : '<span class="muted">Elige 4 Pokémon, en orden.</span>';
  const bar = document.createElement('div'); bar.className = 'row';
  const go = document.createElement('button'); go.className = 'btn primary'; go.textContent = 'Confirmar selección'; go.disabled = !ready || BUSY || !!TP.result; go.onclick = evaluateTP;
  const undo = document.createElement('button'); undo.className = 'btn'; undo.textContent = 'Deshacer'; undo.disabled = BUSY || !!TP.result; undo.onclick = () => { TP.sel = []; drawTP(); drawTPControls(); };
  bar.append(go, undo); sum.appendChild(bar); sum.insertAdjacentHTML('beforeend', TP.result ? '' : relojHTML()); c.appendChild(sum);
  updateProg();
}
function updateProg(){
  const i = $('#tpprog'); if (!i || !TP) return;
  const f = TP.total ? TP.done / TP.total : 0;
  i.style.width = (TP.ready ? 100 : f * 100) + '%';
  i.parentElement.title = TP.ready ? 'Listo: al confirmar, el resultado sale al momento' : `Simulando mientras eliges… ${Math.round(100 * f)} %`;
}
/* se acabó el tiempo del team preview: se completan tus 4 en el orden del equipo */
function tpTimeout(){
  if (!TP || TP.result || BUSY) return;
  for (let i = 0; i < TP.ours.length && TP.sel.length < 4; i++) if (!TP.sel.includes(i)) TP.sel.push(i);
  drawTP(); drawTPControls();
  setStatus('⏱ Se acabó el tiempo: se completan tus 4 con los primeros de tu equipo.');
  evaluateTP();
}
async function evaluateTP(){
  if (BUSY || !TP || TP.sel.length < 4) return;
  relojStop();
  BUSY = true; drawTPControls();
  setStatus(TP.ready ? 'Analizando tu selección…' : 'Terminando las simulaciones (unos segundos)…', true);
  try {
    const r = await api('/api/preview_eval', {id: TP.id, pair: TP.sel});
    TP.result = r; TP.ready = true;
    drawTP(); showTPResult(r);
    const L = $('#log');
    L.insertAdjacentHTML('beforeend', `<p class="turn">Lo que suele traer el rival</p>` +
      r.rivalLeads.map(x => `<p><b>${esc(x.label)}</b> · ${Math.round(x.p*100)} %${x.back ? `<br><span class="dim">atrás: ${esc(x.back.map(i => TP.theirs[i].name).join(', '))}</span>` : ''}<br><span class="dim">${esc(x.tags.join(' · ') || 'sin sinergia especial')}</span></p>`).join('') +
      (r.full ? `<p class="turn">Mejor selección</p><p><b>${esc(r.bestLabel)}</b></p>`
              : `<p class="turn">Mejor lead</p><p><b>${esc(r.ranking.find(x=>x.best).label)}</b><br><span class="dim">Atrás: ${esc(r.bestBack.map(i=>TP.ours[i].name).join(' y '))}</span></p>`));
    L.scrollTop = L.scrollHeight;
    setStatus(`Pulsa <b>${esc($('#newBtn').textContent)}</b> para seguir.`); loadHistory();
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
  BUSY = false; drawTPControls();
}
const LEGEND_SEL = `<details class="legend" data-key="legendSel" data-def="0"><summary>¿Cómo se puntúa la selección?</summary>
<p>Cada una de tus 15 selecciones de 4 con cada lead posible (90 opciones) se puntúa con tres cosas, contra lo que suele traer el rival (sus leads probables con sus 2 de atrás):</p>
<ul><li><b>Turno 1</b> (40 %): el valor del lead tras simular el primer turno contra cada lead suyo, como en el modo de leads (−1 a +1).</li>
<li><b>Partidas</b> (40 %): partidas enteras simuladas con esos 4 (32 por selección), jugadas por el jugador heurístico en los dos bandos y con las mismas semillas para todas las selecciones. Cuenta el % de victorias y lo que queda en pie al final.</li>
<li><b>1 contra 1</b> (20 %): para cada Pokémon que suele traer, lo bien que le responde el mejor de tus 4 en la matriz.</li></ul>
<h5>Matriz «quién gana a quién»</h5>
<p>En cada casilla: <b>golpes que necesitas tú · golpes que necesita él</b> para el KO con el mejor ataque (daño medio, Megas evolucionadas, sin críticos ni clima). Si los dos necesitáis los mismos golpes, gana el más rápido. Verde: ganas; rojo: pierdes; gris: empate. Tus 4 van marcados y los que suele traer el rival llevan su %.</p>
<p>Es un cálculo 1 contra 1: no ve apoyo (Fake Out, redirección, Viento Afín), daño en área ni la Mega a mitad de partida. Por eso no decide solo: las partidas simuladas sí lo recogen.</p>
<h5>Veredicto</h5>
<ul><li><b>Pérdida</b> = total de la mejor − total de la tuya. Menos de 0,04 → correcta · menos de 0,10 → aceptable · más → mejorable. <b>Puntos</b> = 100 × (1 − pérdida / 0,4).</li></ul>
<p class="muted">Las partidas simuladas tienen ruido (unos ±0,05 en el total): dos selecciones a menos de esa distancia son prácticamente equivalentes. Fíjate en el ranking y en las debilidades sin cubrir.</p></details>`;
function matrixHTML(r){
  const M = r.matrix, mineS = new Set(TP.sel), bestS = new Set(r.best);
  const sym = v => v >= 1 ? 'w2' : v > 0 ? 'w1' : v === 0 ? 'eq' : v > -1 ? 'l1' : 'l2';
  let h = '<div class="mxwrap"><table class="mx"><tr><th></th>' + TP.theirs.map((m, j) =>
    `<th title="${esc(m.name)}"><div class="mxh">${esc(m.name)}</div><small>${M.presence[j] >= 0.05 ? Math.round(M.presence[j] * 100) + ' %' : '–'}</small></th>`).join('') + '</tr>';
  TP.ours.forEach((m, i) => {
    h += `<tr class="${mineS.has(i) ? 'msel' : ''}"><td class="mxn">${bestS.has(i) ? '★ ' : ''}${esc(m.name)}</td>`;
    M.d[i].forEach((c, j) => {
      const mv = M.moves && M.moves[i] ? M.moves[i][j] : '', tmv = M.tmoves && M.tmoves[i] ? M.tmoves[i][j] : '';
      const tip = `${m.name} contra ${TP.theirs[j].name}: tú ${c.hu < 99 ? `necesitas ${c.hu} golpe${c.hu > 1 ? 's' : ''} (${Math.round(c.off * 100)} % por golpe${mv ? ' con ' + mv : ''})` : 'no le haces casi nada'}; él ${c.ht < 99 ? `necesita ${c.ht} (${Math.round(c.thr * 100)} %${tmv ? ' con ' + tmv : ''})` : 'no te hace casi nada'}. ${c.spd > 0 ? 'Eres más rápido.' : c.spd < 0 ? 'Él es más rápido.' : 'Misma velocidad.'}`;
      h += `<td class="mxc ${sym(c.v)} ${M.presence[j] >= 0.2 ? '' : 'rare'}" title="${esc(tip)}">${c.hu < 99 ? c.hu : '–'}·${c.ht < 99 ? c.ht : '–'}</td>`;
    });
    h += '</tr>';
  });
  return h + '</table></div><p class="note">Casillas: golpes que necesitas · golpes que necesita él. Filas resaltadas: tus 4. ★: la mejor selección. Pasa el ratón por una casilla para el detalle.</p>';
}
function showTPResultFull(r){
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  const qs = r.ranking.map(o => o.q), lo = Math.min(...qs, -0.1), hi = Math.max(...qs, 0.1);
  let h = verdictHTML(r, `Ganas el ${Math.round(r.mine.win * 100)} % de las partidas simuladas`);
  h += reviewHTML(r.review);
  const juego = (TP.bo3 || {}).juego || 1;
  if (juego < 3 && !(SESSION && SESSION.active)) h += `<div class="row bo3"><button class="btn primary" data-bo3>Partida ${juego + 1} del Bo3 ▸</button><span class="muted">mismo rival: te digo qué trajo y eliges otra vez</span></div>`;
  h += sec('whySel', '¿Por qué?', `<div class="tabs2"><button class="on">Tu selección</button><button>El lead</button></div>` +
    `<div class="tabp">${whyBody(r.why)}</div><div class="tabp" hidden>${whyBody(r.whyLead)}</div>`, true);
  h += sec('mx', 'Quién gana a quién (1 contra 1)', matrixHTML(r), false,
    r.weak.mine.length ? `${r.weak.mine.length} amenaza${r.weak.mine.length > 1 ? 's' : ''} sin respuesta en tus 4` : 'todas cubiertas');
  h += sec('rankSel', 'Ranking de selecciones', topTable(
    '<tr><th>Selección (lead · atrás)</th><th style="width:62px">Turno 1</th><th style="width:62px">Partidas</th><th style="width:52px">1 vs 1</th><th style="width:110px">Total</th></tr>', r.ranking,
    (o, i, cls) => `<tr class="${cls} ${o.mine ? 'mine' : ''} ${o.best ? 'best' : ''}"><td>${o.rank}. ${o.best ? '★ ' : ''}${esc(o.label)}${o.mine ? ' <b style="color:var(--gold)">(tú)</b>' : ''}</td>
      <td>${o.lead >= 0 ? '+' : ''}${o.lead.toFixed(2)}</td><td>${Math.round(o.win * 100)} %</td><td>${o.cover >= 0 ? '+' : ''}${o.cover.toFixed(2)}</td><td>${valueBar(o.q, lo, hi)}</td></tr>`, 6),
    false, `tu selección: puesto ${r.ranking.find(o => o.mine).rank} de 90`);
  h += sec('rivalSel', 'Contra lo que suele traer', '<table><tr><th>Su lead (y atrás)</th><th>Prob.</th><th>Turno 1 tú / mejor</th><th>Victorias tú / mejor</th></tr>' +
    r.rivalLeads.map(x => `<tr><td>${esc(x.label)}<div class="tags2">${x.back.map(i => `<span>${esc(TP.theirs[i].name)}</span>`).join('')}</div></td><td>${Math.round(x.p * 100)} %</td>
      <td><b style="color:${x.mine >= 0 ? 'var(--good)' : 'var(--bad)'}">${x.mine >= 0 ? '+' : ''}${x.mine.toFixed(2)}</b> / ${x.best >= 0 ? '+' : ''}${x.best.toFixed(2)}</td>
      <td><b>${Math.round(x.winMine * 100)} %</b> / ${Math.round(x.winBest * 100)} %</td></tr>`).join('') + '</table>', false,
    r.rivalLeads[0] ? `más probable: ${esc(r.rivalLeads[0].label)}` : '');
  h += LEGEND_SEL;
  box.innerHTML = h;
  wireResult(box);
  const b3 = box.querySelector('[data-bo3]');
  if (b3) b3.onclick = siguientePartidaBo3;
}
/* Bo3: la siguiente partida contra el mismo rival, sabiendo qué trajo en la anterior */
async function siguientePartidaBo3(){
  if (!TP || BUSY) return;
  BUSY = true; setStatus('Preparando la siguiente partida del Bo3…', true);
  try { startPreview(await api('/api/preview_bo3', {id: TP.id})); }
  catch(e){ setStatus('⚠ ' + esc(e.message)); BUSY = false; }
}
function showTPResult(r){
  if (r.full) return showTPResultFull(r);
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  const qs = r.ranking.map(o=>o.q), lo = Math.min(...qs, -0.1), hi = Math.max(...qs, 0.1);
  let h = verdictHTML(r, `${r.points} puntos`);
  h += reviewHTML(r.review);
  // las dos explicaciones, en pestañas (empieza por la del mejor lead)
  const same = r.ranking.find(x => x.mine && x.best);
  const tabs = same ? [['Por qué es el mejor', r.whyBest], ['Detalles de tu lead', r.why]]
                    : [[`Por qué ${r.bestLabel} es mejor`, r.whyBest], ['Qué falla en tu lead', r.why]];
  h += sec('whyTP', '¿Por qué?', `<div class="tabs2">${tabs.map((t, i) => `<button class="${i ? '' : 'on'}">${esc(t[0])}</button>`).join('')}</div>` +
    tabs.map((t, i) => `<div class="tabp"${i ? ' hidden' : ''}>${whyBody(t[1])}</div>`).join(''), true);
  h += sec('rank', 'Ranking de leads', topTable(
    '<tr><th>Lead</th><th style="width:110px">Valor</th><th style="width:60px" title="Golpes de ≥50 % que reciben de sus leads probables">Golpes graves</th></tr>', r.ranking,
    (o, i, cls) => `<tr class="${cls} ${o.mine?'mine':''} ${o.best?'best':''}"><td>${i+1}. ${o.best?'★ ':''}${esc(o.label)}${o.mine?' <b style="color:var(--gold)">(tú)</b>':''}</td><td>${valueBar(o.q, lo, hi)}</td><td>${o.severe}</td></tr>`, 5),
    false, `tu lead: puesto ${r.ranking.findIndex(o => o.mine) + 1} de ${r.ranking.length}`);
  h += sec('rivalLeads', 'Contra sus leads probables', '<table><tr><th>Su lead</th><th>Prob.</th><th>Tú</th><th>Mejor</th></tr>' +
    r.rivalLeads.map(x => `<tr><td>${esc(x.label)}<div class="tags2">${x.tags.slice(0,2).map(t=>`<span>${esc(t)}</span>`).join('')}</div></td><td>${Math.round(x.p*100)} %</td>
      <td style="color:${x.mine>=0?'var(--good)':'var(--bad)'}">${x.mine>=0?'+':''}${x.mine.toFixed(2)}</td><td>${x.best>=0?'+':''}${x.best.toFixed(2)}</td></tr>`).join('') + '</table>',
    false, r.rivalLeads[0] ? `más probable: ${esc(r.rivalLeads[0].label)}` : '');
  h += LEGEND_TP.replace('id="legendTP"', 'data-key="legendTP" data-def="0"');
  box.innerHTML = h;
  wireResult(box);
}

/* ---------------- team sheet lateral ---------------- */
let SHEETS = null, SHEET_TAB = 0;
try { SHEET_TAB = +localStorage.getItem('vgclab.sheetTab') || 0; } catch(e){}
function natTxt(c){
  const S = {atk:'Atq', def:'Def', spa:'AtE', spd:'DfE', spe:'Vel'};
  if (!c.nature) return '';
  return ` · <b>${esc(c.nature)}</b>` + (c.natureUp ? ` <em><span class="u">+${S[c.natureUp]}</span> <span class="d">−${S[c.natureDown]}</span></em>` : ' <em>(neutra)</em>');
}
function sheetState(c, side){
  if (!POS) return null;
  const v = POS.view.sides[side].pokemon;
  const m = v.find(x => toID(x.baseSpecies) === toID(c.baseSpecies));
  if (!m) return (side === 1 && POS.hiddenBench) ? null : {cls:'out', txt: side === 0 ? 'no traído' : 'no traído'};
  if (m.fainted) return {cls:'fnt', txt:'debilitado'};
  if (m.active) return {cls:'act', txt:'en campo'};
  return {cls:'bench', txt:'atrás'};
}
function drawSheet(){
  $('#tabMine').classList.toggle('on', PANE === 'sheet' && SHEET_TAB === 0); $('#tabFoe').classList.toggle('on', PANE === 'sheet' && SHEET_TAB === 1);
  const box = $('#sheet');
  if (!SHEETS) { box.innerHTML = '<div class="empty">Aquí verás la hoja de tu equipo (objetos, habilidades, naturalezas y movimientos) y la del rival.</div>'; return; }
  const list = SHEET_TAB === 0 ? SHEETS.ours : SHEETS.theirs;
  box.innerHTML = '';
  for (const c of list) {
    const st = sheetState(c, SHEET_TAB);
    const d = document.createElement('div'); d.className = 'sh-m' + (st && st.cls === 'out' ? ' dim' : '');
    const h = document.createElement('div'); h.className = 'sh-h';
    h.appendChild(iconImg(c));
    h.insertAdjacentHTML('beforeend', `<div><b>${esc(c.name)}</b><small>@ ${esc(c.item || 'sin objeto')}</small></div>` +
      (st ? `<span class="sh-b ${st.cls}">${st.txt}</span>` : ''));
    d.appendChild(h);
    d.insertAdjacentHTML('beforeend', `<div class="sh-l">${esc(c.ability)}${natTxt(c)}${c.mega ? ` · <span title="${esc(c.mega.ability)}">Mega: ${esc(c.mega.name)}</span>` : ''}</div>`);
    d.insertAdjacentHTML('beforeend', '<div class="sh-mv">' + c.moves.map(m =>
      `<span style="background:${TYPE_COLORS[m.type]||'#ccc'}" title="${esc(m.type)} · ${esc(ES.cat[m.category]||m.category)}${m.basePower?' · '+m.basePower:''}${m.priority?' · prio '+(m.priority>0?'+':'')+m.priority:''}&#10;${esc(m.desc||'')}">${esc(m.name)}</span>`).join('') + '</div>');
    d.onmousemove = e => showTip(e, c, SHEET_TAB === 0); d.onmouseleave = hideTip;
    box.appendChild(d);
  }
}
function fakeOutNote(){
  const out = [];
  for (const [s, who] of [[0,'Tu'],[1,'Su']]) for (const m of POS.view.sides[s].pokemon) {
    if (!m.active) continue;
    const fo = (m.moves||[]).find(x => FIRST_TURN_MOVES.includes(x.id));
    if (!fo) continue;
    if (!m.firstTurn) { out.push(`<p class="dim">${who} ${esc(m.name)} lleva más de un turno en el campo: ${esc(fo.name)} fallaría.</p>`); continue; }
    // ¿a quién puede tocar? (Campo Psíquico, Armor Tail... protegen al otro bando)
    const targets = POS.view.sides[1-s].pokemon.filter(x => x.active);
    const safe = targets.filter(x => x.psyProtected || x.prioShield);
    if (safe.length && safe.length >= targets.length)
      out.push(`<p>🛡 ${who} <b>${esc(m.name)}</b> acaba de entrar, pero su ${esc(fo.name)} <b>no funciona</b>: ${safe.map(x=>esc(x.name)).join(' y ')} ${safe.length>1?'están protegidos':'está protegido'} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else if (safe.length)
      out.push(`<p>⚡ ${who} <b>${esc(m.name)}</b> acaba de entrar: ${esc(fo.name)} funciona, pero no contra ${esc(safe[0].name)} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else
      out.push(`<p>⚡ ${who} <b>${esc(m.name)}</b> acaba de entrar: <b>${esc(fo.name)} funciona</b> este turno.</p>`);
  }
  return out.join('');
}
