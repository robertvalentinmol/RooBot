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
    setStatus(ic('alerta') + ' '+esc(e.message)); BUSY=false;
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
  // v58: los leads de tu ficha (si ya está calculada) para tenerlos a mano mientras eliges
  TP.ficha = null;
  const tid = TP.id;
  if (!TP.review) api('/api/ficha/start', {team: $('#team').value, solo_cache: true}).then(f => {
    if (TP && TP.id === tid) { TP.ficha = f && f.ready ? f.ficha : false; if (!TP.result) drawTPControls(); }
  }).catch(() => {});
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
      c.insertAdjacentHTML('beforeend', `<div class="n">${esc(m.name)}</div><div class="ty">${m.types.map(tipoPill).join('')}</div><div class="it">${esc(m.item||'')}</div>`);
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
      // v54: al pasar el ratón, su hoja completa en el panel de la derecha (se queda hasta que pases por otro)
      c.onmouseenter = () => hojaTP(m, key === 'me');
      row.appendChild(c);
    });
    tp.appendChild(row);
  }
}
function toggleTP(i){
  if (TP.result || BUSY) return;
  const k = TP.sel.indexOf(i);
  if (k >= 0) TP.sel.splice(k, 1); else if (TP.sel.length < 4) TP.sel.push(i);
  // con tus 4 elegidos, la app ya va simulando tu selección con tu lead: al confirmar, la nota sale al momento
  if (TP.sel.length === 4) api('/api/preview_hint', {id: TP.id, sel: TP.sel}).catch(() => {});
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
  sum.innerHTML = '';          // (v52: lo elegido ya se ve en las casillas de arriba)
  const bar = document.createElement('div'); bar.className = 'row';
  const go = document.createElement('button'); go.className = 'btn primary'; go.textContent = 'Confirmar selección'; go.disabled = !ready || BUSY || !!TP.result; go.onclick = evaluateTP;
  const undo = document.createElement('button'); undo.className = 'btn'; undo.textContent = 'Deshacer'; undo.disabled = BUSY || !!TP.result; undo.onclick = () => { TP.sel = []; drawTP(); drawTPControls(); };
  bar.append(go, undo); sum.appendChild(bar); sum.insertAdjacentHTML('beforeend', TP.result ? '' : relojHTML()); c.appendChild(sum);
  if (!TP.result) c.insertAdjacentHTML('beforeend', tpAyudas());
  for (const b of c.querySelectorAll('[data-usar]')) b.onclick = () => usarSeleccion(JSON.parse(b.dataset.usar));
  updateProg();
}
/* v58: tus leads de «Mi equipo» y lo que elegiste la última vez contra un equipo parecido */
const nombresLead = t => String(t || '').split(/\s*(?:\+| y |,)\s*/).filter(Boolean);
function tpAyudas(){
  if (!TP || TP.review) return '';
  const idx = n => TP.ours.findIndex(m => m.name === n);
  const fila = (lead, back, extra, usar) => `<div class="tpa-f">${lead.map(n => pkIcon(n)).join('')}<span class="tpa-sep">atrás</span>${back.map(n => pkIcon(n, 'pq')).join('')}${extra}
      ${usar ? `<button class="btn sm tpa-usar" data-usar='${esc(JSON.stringify(usar))}'>Usar</button>` : ''}</div>`;
  let h = '';
  const f = TP.ficha;
  if (f && (f.leads || []).length) {
    h += `<section class="tpa"><h4>${ic('doc')} Tus leads <small>de «Mi equipo»</small></h4>` + f.leads.slice(0, 3).map(l => {
      const lead = nombresLead(l.label), back = nombresLead(l.back), sel = [...lead, ...back].map(idx);
      return fila(lead, back, `<span class="tpa-n" title="Equipos del metajuego con buen turno 1">${l.buenos}/${l.total}</span>`, sel.every(i => i >= 0) && sel.length === 4 ? sel : null);
    }).join('') + (f.notes ? `<p class="tpa-nota" title="${esc(f.notes)}">${esc(f.notes.split('\n')[0])}</p>` : '') + '</section>';
  } else if (TP.ficha === false) {
    h += `<section class="tpa vacia"><h4>${ic('doc')} Tus leads</h4><p>Calcula la ficha en «Mi equipo» y tus mejores leads saldrán aquí.</p></section>`;
  }
  const u = TP.ultima;
  if (u && u.sel) {
    const cuando = new Date(u.fecha.replace(' ', 'T')).toLocaleDateString('es-ES', {day: 'numeric', month: 'short'});
    const res = u.riesgoMine != null ? `<b>${u.pts}</b> puntos · riesgo ${numES(u.riesgoMine)}` : u.winMine != null ? `ganabas el <b>${Math.round(100 * u.winMine)} %</b>` : `<b>${u.pts}</b> puntos`;
    const mej = u.best && u.best.join() !== u.sel.join() ? (u.riesgoBest != null ? ` · la recomendada, ${numES(u.riesgoBest)}` : u.winBest != null ? ` · la mejor, el ${Math.round(100 * u.winBest)} %` : ' · había una mejor') : ' · era de las mejores';
    const sel = u.sel.map(idx);
    h += `<section class="tpa"><h4>${ic('repetir')} La última vez <small>${esc(cuando)} · ${u.mismo ? 'este mismo equipo' : `equipo parecido (${u.iguales} de 6 iguales)`}</small></h4>
      ${fila(u.sel.slice(0, 2), u.sel.slice(2), `<span class="tpa-t ${u.tone || ''}"></span>`, sel.every(i => i >= 0) ? sel : null)}
      <p class="tpa-res">${res}${mej}</p>
      ${u.best && u.best.join() !== u.sel.join() ? `<div class="tpa-mejor"><small>${u.riesgoBest != null ? "La recomendada era" : "La mejor era"}</small>${fila(u.best.slice(0, 2), u.best.slice(2), '', u.best.map(idx).every(i => i >= 0) ? u.best.map(idx) : null)}</div>` : ''}
    </section>`;
  }
  return h ? `<div class="tp-ayudas">${h}</div>` : '';
}
function usarSeleccion(sel){
  if (!TP || TP.result || BUSY || !Array.isArray(sel) || sel.length !== 4) return;
  TP.sel = sel.slice();
  api('/api/preview_hint', {id: TP.id, sel: TP.sel}).catch(() => {});
  drawTP(); drawTPControls();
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
  setStatus('Se acabó el tiempo: se completan tus 4 con los primeros de tu equipo.');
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
  } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); }
  BUSY = false; drawTPControls();
}
function showTPResultFull(r){
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  const bo = r.ranking.find(o => o.best), mo = r.ranking.find(o => o.mine), otra = !!(bo && mo && !mo.best);
  // v68: la nota sale sólo del riesgo de la selección (tus 4 y tu lead)
  const sub = r.mine.riesgo != null ? `Riesgo ${numES(r.mine.riesgo)}` + (otra ? ` · el mínimo posible, ${numES(r.bestStats.riesgo)}` : ' · el mínimo posible') : `${r.points} puntos`;
  let h = verdictHTML(r, sub);
  if (otra) h += `<div class="vplays"><div class="vp best"><span>Recomendada</span>${esc(bo.label)}</div><div class="vp"><span>La tuya</span>${esc(mo.label)}</div></div>`;
  h += riesgoTPHTML(r, otra);
  h += reviewHTML(r.review);
  const juego = (TP.bo3 || {}).juego || 1;
  const bo3 = juego < 3 && !(SESSION && SESSION.active) ? `<button class="btn primary" data-bo3>Partida ${juego + 1} del Bo3 ▸</button><span class="muted">mismo rival: te digo qué trajo y eliges otra vez</span>` : '';
  const duda = r.puedeDudar ? `<button class="btn ghost duda-b" data-dudatp title="Guárdala para ajustar los criterios del team preview">${ic('duda')} No me convence</button>` : '';
  if (bo3 || duda) h += `<div class="row bo3 vnext">${bo3}${duda}</div>`;
  const res = (r.resumen || []).filter((l, i) => !(i === 0 && otra && /^(Menos arriesgada|Algo menos arriesgada):/.test(l)));
  const si = r.simInfo;
  const sim = si ? `<p class="siminfo">Partidas simuladas, sólo información: ganas el ${Math.round(100 * si.mine)} %` +
    (otra && si.comparable ? ` · con la recomendada, el ${Math.round(100 * si.best)} %` : '') + (si.tandas > 1 ? ` (media de ${si.tandas} tandas)` : '') + '.</p>' : '';
  h += `<h4 class="whyhead">Por qué</h4><div class="resumen">${res.map(l => `<p>${md(l)}</p>`).join('')}${sim}</div>` +
    `<details class="detalle"><summary>Ver detalle</summary><div class="tabs2"><button class="on">Tu selección</button><button>El lead</button></div>` +
    `<div class="tabp">${whyBody(r.why)}</div><div class="tabp" hidden>${whyBody(r.whyLead)}</div></details>`;
  box.innerHTML = h;
  wireResult(box);
  const b3 = box.querySelector('[data-bo3]');
  if (b3) b3.onclick = siguientePartidaBo3;
  const db = box.querySelector('[data-dudatp]');
  if (db) db.onclick = async () => {
    db.disabled = true;
    try {
      await api('/api/duda_tp', {id: TP.id});
      db.outerHTML = `<span class="duda-ok">${ic('dos')} Guardado para ajustar los criterios</span>`;
      setStatus('Guardado. Con estos casos se ajustan los criterios del team preview.');
    } catch(e){ db.disabled = false; setStatus(ic('alerta') + ' ' + esc(e.message)); }
  };
}
const numES = x => (Math.round(10 * x) / 10).toFixed(1).replace('.', ',');
/* v68: el riesgo de la selección, lo único que cuenta en la nota: cada agujero con lo que suma */
function riesgoTPHTML(r, otra){
  const R = r.riesgo;
  if (!R || !R.mine) return '';
  const max = otra ? 3 : 4;
  const lineas = a => a.lineas.length
    ? a.lineas.slice(0, max).map(l => `<li><span>${md(l.t)}</span><b class="ag-w">+${numES(l.peso)}</b></li>`).join('') + (a.lineas.length > max ? `<li class="muted">y ${a.lineas.length - max} más</li>` : '')
    : '<li class="muted">Sin agujeros</li>';
  const col = (t, a) => `<div class="ag-c"><span>${t} · ${numES(a.total)}</span><ul>${lineas(a)}</ul></div>`;
  return `<div class="ag rg"><h4>${ic('alerta')} Riesgo <small>· sus 4 y su lead: lo que cuenta en la nota</small></h4>
    <div class="ag-g${otra ? ' dos' : ''}">${col('La tuya', R.mine)}${otra && R.best ? col('Recomendada', R.best) : ''}</div></div>`;
}
/* Bo3: la siguiente partida contra el mismo rival, sabiendo qué trajo en la anterior */
async function siguientePartidaBo3(){
  if (!TP || BUSY) return;
  BUSY = true; setStatus('Preparando la siguiente partida del Bo3…', true);
  try { startPreview(await api('/api/preview_bo3', {id: TP.id})); }
  catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); BUSY = false; }
}
function showTPResult(r){
  if (r.full) return showTPResultFull(r);
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  let h = verdictHTML(r, `${r.points} puntos`);
  h += reviewHTML(r.review);
  // las dos explicaciones, en pestañas (empieza por la del mejor lead)
  const same = r.ranking.find(x => x.mine && x.best);
  const tabs = same ? [['Por qué es el mejor', r.whyBest], ['Detalles de tu lead', r.why]]
                    : [[`Por qué ${r.bestLabel} es mejor`, r.whyBest], ['Qué falla en tu lead', r.why]];
  h += sec('whyTP', '¿Por qué?', `<div class="tabs2">${tabs.map((t, i) => `<button class="${i ? '' : 'on'}">${esc(t[0])}</button>`).join('')}</div>` +
    tabs.map((t, i) => `<div class="tabp"${i ? ' hidden' : ''}>${whyBody(t[1])}</div>`).join(''), true);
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
      out.push(`<p>${ic('escudo')} ${who} <b>${esc(m.name)}</b> acaba de entrar, pero su ${esc(fo.name)} <b>no funciona</b>: ${safe.map(x=>esc(x.name)).join(' y ')} ${safe.length>1?'están protegidos':'está protegido'} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else if (safe.length)
      out.push(`<p>${it('kingsrock', 'p')} ${who} <b>${esc(m.name)}</b> acaba de entrar: ${esc(fo.name)} funciona, pero no contra ${esc(safe[0].name)} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else
      out.push(`<p>${it('kingsrock', 'p')} ${who} <b>${esc(m.name)}</b> acaba de entrar: <b>${esc(fo.name)} funciona</b> este turno.</p>`);
  }
  return out.join('');
}

/* v54: la hoja de un Pokémon del team preview, grande, en el panel de la derecha */
const STAT_ES = {hp: 'PS', atk: 'Ataque', def: 'Defensa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidad'};
/* v63: las estadísticas como en la tarjeta de Champions: el valor y una barra naranja con los SP que lleva (de 32).
   Del rival, el rango de 0 a 32 SP con la barra rayada. ▲ ▼: lo que sube y baja su naturaleza */
const ST_CH = [['hp', 'PS', 'PS'], ['atk', 'Ataque', 'Ata'], ['def', 'Defensa', 'Def'], ['spa', 'At. Esp.', 'AtE'], ['spd', 'Def. Esp.', 'DfE'], ['spe', 'Velocidad', 'Vel']];
function statsCampeon(m, mine, compacto){
  const real = mine && m.stats, rango = !mine && m.statsMin && m.statsMax;
  if (!real && !rango) return '';
  const fila = ([k, l, c]) => {
    const nat = m.natureUp === k ? '<em class="nu">▲</em>' : m.natureDown === k ? '<em class="nd">▼</em>' : '';
    const sp = real && m.sp ? (m.sp[k] || 0) : null;           // (las fichas guardadas antes de la v63 no traen los SP)
    const val = real ? `<b>${m.stats[k]}</b>` : `<b class="rg">${m.statsMin[k]}–${m.statsMax[k]}</b>`;
    const bar = sp != null ? `<i style="width:${Math.round(100 * sp / 32)}%"></i>` : real ? '' : '<i class="rayas"></i>';
    return `<div class="sc-r${k === 'spe' ? ' vel' : ''}"><span>${compacto ? c : l}${nat}</span>${val}<span class="sc-b">${bar}</span><small>${sp != null ? sp : ''}</small></div>`;
  };
  return `<div class="sc${compacto ? ' cmp' : ''}">${ST_CH.map(fila).join('')}</div>`;
}
function hojaTP(m, mine){
  const panel = $('#sidepanel'); if (!panel) return;
  let box = $('#tpHoja');
  if (!box) { box = document.createElement('div'); box.id = 'tpHoja'; panel.prepend(box); }   // fuera del registro: se ve aunque esté plegado
  const bs = m.baseStats || null;
  const barra = (k, v) => {
    const mark = m.natureUp === k ? ' up' : m.natureDown === k ? ' down' : '';
    const col = v >= 120 ? '#3fd07f' : v >= 90 ? '#9ad04a' : v >= 60 ? '#ffcb3d' : '#f2865c';
    return `<div class="hs-st${mark}"><span>${STAT_ES[k]}${mark ? (mark === ' up' ? ' ▲' : ' ▼') : ''}</span><b>${v}</b><i><u style="width:${Math.min(100, v / 1.6)}%;background:${col}"></u></i></div>`;
  };
  const mv = x => `<div class="hs-mv" style="--tc:${TYPE_COLORS[x.type] || '#999'}"><span class="tyi">${typeIcon(x.type)}${typeImg(x.type)}</span><b>${esc(x.name)}</b>
      <small>${esc(TYPE_ES[x.type] || x.type)} · ${esc((ES.cat || {})[x.category] || x.category)}${x.basePower ? ' · ' + x.basePower : ''}${x.priority ? ` · prio ${x.priority > 0 ? '+' : ''}${x.priority}` : ''}</small></div>`;
  box.innerHTML = `<div class="hs-cab"><div class="hs-sp"></div><div><h4>${esc(m.name)}</h4><div class="hs-ty">${(m.types || []).map(tipoPill).join('')}</div>
      <div class="hs-it">${itemIco(m.itemNum)}<span>${esc(m.item || 'Sin objeto')}</span></div><div class="hs-ab">✦ ${esc(m.ability || '?')}</div>
      ${m.nature ? `<div class="hs-na">${esc(m.nature)}</div>` : ''}</div></div>
    <div class="hs-mvs">${(m.moves || []).map(mv).join('')}</div>
    ${statsCampeon(m, mine) || (bs ? `<div class="hs-sts">${['hp', 'spa', 'atk', 'spd', 'def', 'spe'].map(k => barra(k, bs[k])).join('')}</div>` : '')}
    ${m.mega ? `<div class="hs-mega">✦ Mega: <b>${esc(m.mega.name)}</b> · ${(m.mega.types || []).map(t => esc(TYPE_ES[t] || t)).join('/')} · ${esc(m.mega.ability || '')} · Vel ${m.mega.baseSpe}</div>` : ''}
    ${mine ? '' : '<div class="hs-real">Sus SP no se ven en la hoja: cada estadística va de 0 a 32 SP.</div>'}`;
  box.querySelector('.hs-sp').appendChild(spriteImg(m, false));
  box.classList.toggle('mio', !!mine);
}
