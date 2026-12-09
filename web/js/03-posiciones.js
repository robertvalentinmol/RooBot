/* RooBot · posiciones: pedir una, confirmar, veredicto y explicación. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- flujo ---------------- */
function setStatus(html, spin){ $('#status').innerHTML = (spin?'<span class="spin"></span>':'<span class="arrow">▸</span>') + `<span>${html}</span>`; }
const MODES = {
  inicio:  {t: 'Entrenar', d: ''},
  sesion:  {t: 'Entrenar', d: 'La sesión de hoy.', b: 'Siguiente ▸'},
  progreso: {t: 'Mi progreso', d: '', b: 'Actualizar'},
  mixto:   {t: 'Posiciones', d: 'Elige la jugada de tus dos Pokémon.', b: 'Nueva posición'},
  lead:    {t: 'Posiciones', d: 'Turno 1: qué hacen tus leads.', b: 'Nueva posición'},
  medio:   {t: 'Posiciones', d: 'Un turno del medio de la partida.', b: 'Nueva posición'},
  final:   {t: 'Posiciones', d: 'Final: calculado hasta el último turno.', b: 'Nueva posición'},
  preview: {t: 'Team preview', d: 'Elige tus 4: los 2 primeros salen de lead.', b: 'Nuevo team preview'},
  repaso:  {t: 'Repasar errores', d: 'Las posiciones que fallaste.', b: 'Siguiente error'},
  focus:   {t: 'Mi punto débil', d: 'Posiciones de lo que estás entrenando.', b: 'Nueva posición'},
  quiz:    {t: 'Velocidades y daños', d: '¿Quién se mueve antes? ¿Te deja KO?', b: 'Nueva pregunta'},
  replay:  {t: 'Tus partidas', d: 'Se buscan solas en Showdown; también puedes pegar una.', b: 'Actualizar'},
  revision: {t: 'Revisar la app', d: 'Tú decides quién tiene razón.', b: 'Siguiente desacuerdo'},
  plan:    {t: 'Ficha del equipo', d: 'Cómo juega tu equipo y su hoja para el torneo.', b: 'Crear ficha'},
};
const PHASES = ['mixto', 'lead', 'medio', 'final'];
const PHASE = 'mixto';     // la app elige la fase: busca las posiciones donde más cuesta equivocarse
const NAV_OF = {mixto: 'posiciones', lead: 'posiciones', medio: 'posiciones', final: 'posiciones', focus: 'progreso',
  sesion: 'inicio', critica: 'posiciones', weak: 'progreso', revision: 'progreso'};
/* entrenar contra una amenaza de la ficha: posiciones contra equipos que la llevan */
let THREAT = null;
function rivalFor(){
  if (THREAT && THREAT.equipos.length) return THREAT.equipos[Math.floor(Math.random() * THREAT.equipos.length)];
  return $('#rival').value;
}
async function trainThreat(especie){
  try {
    const r = await api('/api/rivales_con?especie=' + encodeURIComponent(especie));
    if (!r.equipos.length) { setStatus(`No hay equipos con ${esc(especie)} en esta regulación.`); return; }
    $('#rival').value = '';
    THREAT = r;
    goNav('posiciones', null, true);
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
}
function threatNote(){
  return THREAT ? `<p class="threat">🎯 Contra equipos con <b>${esc(THREAT.especie)}</b> (${THREAT.equipos.length}) · <a href="#" data-unthreat>quitar</a></p>` : '';
}
function goNav(k, phase, keepThreat){
  relojStop();
  if (!keepThreat) THREAT = null;
  if (SESSION && SESSION.active && k !== 'sesion') SESSION.awaiting = false;   // fuera de la sesión: no cuenta
  if (k === 'inicio') return showHome();
  leaveHome();
  if (k === 'sesion' && SESSION && SESSION.active) { sessionNext(); return; }
  if (k === 'weak') k = 'progreso';          // «Mi punto débil» está ahora dentro de «Mi progreso»
  if (k === 'critica') k = 'posiciones';     // todas las posiciones son ya decisiones críticas
  $('#kind').value = k === 'posiciones' ? PHASE : k; newExercise();
}
function leaveHome(){
  if (!document.body.classList.contains('home')) return;
  document.body.classList.remove('home'); $('#homeCard').style.display = 'none'; showProgress(false);
}
function markNav(kind){
  const m = MODES[kind] || MODES.mixto;
  const nav = NAV_OF[kind] || kind;
  for (const b of document.querySelectorAll('#rail .nav')) b.classList.toggle('on', b.dataset.kind === nav);
  if (document.querySelector('#navMore .nav.on')) $('#navMore').open = true;
  $('#modeTitle').textContent = m.t; $('#modeDesc').textContent = m.d;
  if (m.b) $('#newBtn').textContent = m.b;
}
/* panel derecho: registro y hojas de equipo en pestañas */
let PANE = 'log';
function showPane(p){
  PANE = p;
  $('#paneLog').classList.toggle('on', p === 'log'); $('#paneSheet').classList.toggle('on', p === 'sheet');
  $('#tabLog').classList.toggle('on', p === 'log');
  if (p === 'log') $('#tabLog').classList.remove('unread');
  drawSheet();
}
let NAV_WAIT = null;
async function newExercise(){
  relojStop();
  if (BUSY) {
    // aún está calculando lo anterior: en vez de ignorar el clic, se hace en cuanto acabe
    clearTimeout(NAV_WAIT);
    setStatus('Un momento: termino lo que estaba calculando y voy…', true);
    NAV_WAIT = setTimeout(newExercise, 400);
    return;
  }
  clearTimeout(NAV_WAIT);
  leaveHome();
  markNav($('#kind').value);
  clearTimeout(POLL);
  const kind = $('#kind').value;
  if (kind === 'quiz') { showReplayMode(false); showPlanMode(false); showProgress(false); return newQuiz(); }
  if (kind === 'replay') { showPlanMode(false); showProgress(false); return enterReplay(); }
  if (kind === 'plan') { showProgress(false); return enterPlan(); }
  if (kind === 'progreso') return enterProgress();
  if (kind === 'revision') { showQuizMode(false); showReplayMode(false); showPlanMode(false); showProgress(false); return nextRevision(); }
  if (kind === 'sesion') return enterSession();
  showProgress(false);
  showPlanMode(false);
  showQuizMode(false); showReplayMode(false); delete $('#log').dataset.quiz;
  if (kind === 'preview') return newPreview();
  BUSY = true; $('#newBtn').disabled = true;
  const repaso = kind === 'repaso';
  setStatus(repaso ? 'Buscando un error para repasar…' : kind === 'focus' ? 'Buscando una posición…' : 'Buscando una posición…', true);
  overlay(repaso ? '<div class="ball spin"></div><b>Recuperando un error…</b><p>Te lo planteo otra vez, sin decirte qué elegiste.</p>'
                 : '<div class="ball spin"></div><b>Preparando el combate…</b><p>Jugando partidas internas hasta dar con una posición en la que equivocarse cueste.</p>');
  $('#resultCard').style.display='none';
  try {
    const k2 = kind === 'focus' ? (FOCUS ? 'focus:' + FOCUS : 'focus') : kind;
    if (kind === 'focus') { setStatus('Buscando una posición en la que importe lo que quieres entrenar…', true); }
    const r = repaso ? await api('/api/review_next', {})
                     : await api('/api/new', {team:$('#team').value, rival: rivalFor(), kind: k2, realistic: OPT.realistic});
    if (r.kind === 'preview') { startPreview(r); $('#newBtn').disabled = false; return; }
    startPosition(r);
  } catch(e){
    overlay(`<div class="ball"></div><b>${repaso ? 'Nada que repasar' : 'No se pudo generar'}</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ '+esc(e.message)); BUSY=false;
  }
  $('#newBtn').disabled = false;
}
function flagsHTML(o){
  const f = [];
  if (o.review) f.push('repaso'); if (o.endgame) f.push('final calculado');
  return f.length ? `<span class="flags">${f.map(x=>`<span>${x}</span>`).join('')}</span>` : '';
}
function reviewIntro(rv){
  if (!rv) return '';
  return `<p>🔁 Repaso de un error del ${esc(rv.fecha)}.</p>`;
}
function startPosition(r){
  $('#replayCard').style.display = 'none'; $('#controlsCard').style.display = ''; $('#fieldCard').style.display = '';
  TP = null; $('#tp').className = ''; $('#mons').style.display = '';
  POS = r; PICK=[null,null]; PEND=[null,null];
  drawField(); overlay(null); BUSY=false; drawControls();
  if (r.focus) { FOCUS = r.focus.cat; try { localStorage.setItem('vgclab.focus', FOCUS); } catch(e){} }
  $('#log').innerHTML = `<p class="turn">Turno ${POS.turn} · ${ES.kind[POS.kind]||POS.kind}</p>${flagsHTML(POS)}` + reviewIntro(POS.review) +
    (r.focus ? `<p>🎯 Entrenando: <b>${esc(r.focus.label)}</b>.</p>` : '') + threatNote() +
    `<p class="dim">Pasa el ratón por un Pokémon para ver su hoja.</p>`;
  SHEETS = POS.sheets || null; drawSheet();
  setStatus('¿Qué harán tus Pokémon?');
  relojStart('pos', posTimeout);
}
/* se acabó el tiempo: como en el juego, quien no ha elegido usa su primer movimiento */
function posTimeout(){
  if (!POS || BUSY || $('#resultCard').style.display === 'block') return;
  for (const s of [0, 1]) if (!PICK[s]) { const o = POS.view.options[s]; PICK[s] = o.find(x => x.kind === 'move') || o[0]; }
  drawControls();
  setStatus('⏱ Se acabó el tiempo: como en el juego, se usa el primer movimiento de quien no había elegido.');
  $('#log').insertAdjacentHTML('beforeend', '<p class="bo3h">⏱ Se acabó el tiempo: se usó el primer movimiento de quien no había elegido.</p>');
  evaluate();
}
function reviewHTML(rv){
  if (!rv) return '';
  if (rv.guardado) return '<div class="rv saved">📌 Guardado para repasar mañana.</div>';
  if (!rv.repaso) return '';
  const a = rv.antes || {};
  const antes = a.eleccion ? ` La otra vez elegiste «${esc(a.eleccion)}».` : '';
  if (rv.dominado) return `<div class="rv ok">🏆 <b>¡Dominado!</b> Ya no volverá a salir.</div>`;
  if (rv.ok) return `<div class="rv ok">✓ <b>Repaso superado.</b> Vuelve en ${rv.proximo} días.</div>`;
  return `<div class="rv bad">✗ <b>Repaso fallado.</b>${antes} Vuelve mañana.</div>`;
}
async function evaluate(){
  if (BUSY) return; relojStop(); BUSY = true; drawControls();
  setStatus('Analizando la posición con el simulador (unos segundos)' +
            (POS.kind === 'final' ? ', y después el final hasta el último turno…' : '…'), true);
  const choice = PICK[0].choice + ', ' + PICK[1].choice;
  try {
    const r = await api('/api/evaluate', {id:POS.id, choice, label:jointLabel()});
    await playTurn(r.events, r.reply);
    showResult(r);
    setStatus(`Pulsa <b>${esc($('#newBtn').textContent)}</b> para seguir.`); loadHistory();
  } catch(e){ setStatus('⚠ '+esc(e.message)); BUSY=false; drawControls(); }
}
/* secciones plegables que recuerdan si las dejaste abiertas */
function sec(key, title, body, openDefault, note){
  return `<details class="sec" data-key="${key}" data-def="${openDefault?1:0}"><summary>${title}${note ? `<small>${note}</small>` : ''}</summary><div class="body">${body}</div></details>`;
}
function wireResult(box){
  for (const d of box.querySelectorAll('details[data-key]')) {
    let st = null; try { st = localStorage.getItem('vgclab.sec.' + d.dataset.key); } catch(e){}
    d.open = st === null ? d.dataset.def === '1' : st === '1';
    d.addEventListener('toggle', () => { try { localStorage.setItem('vgclab.sec.' + d.dataset.key, d.open ? '1' : '0'); } catch(e){} });
  }
  for (const b of box.querySelectorAll('.morebtn')) b.onclick = () => {
    const t = b.previousElementSibling; t.classList.toggle('all');
    b.textContent = t.classList.contains('all') ? 'Ver menos' : b.dataset.label;
  };
  for (const g of box.querySelectorAll('.tabs2')) {
    const panes = [...g.parentElement.querySelectorAll(':scope > .tabp')];
    g.querySelectorAll('button').forEach((b, i) => b.onclick = () => {
      g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      panes.forEach((p, k) => p.hidden = k !== i);
    });
  }
  const card = $('#resultCard');
  if (!matchMedia('(min-width:1400px)').matches) setTimeout(() => card.scrollIntoView({behavior: 'smooth', block: 'start'}), 50);
  else card.scrollTop = 0;
}
function listBody(items){ return `<ul>${items.map(l=>`<li>${md(l)}</li>`).join('')}</ul>`; }
function whyBody(lines){ return lines && lines.length ? `<div class="why">${listBody(lines)}</div>` : ''; }
/* resumen: las primeras razones a la vista y el resto con «Ver todas» */
function whyShort(lines, n = 3){
  if (!lines || !lines.length) return '';
  return `<div class="why"><ul>${lines.map((l, i) => `<li${i >= n ? ' class="more"' : ''}>${md(l)}</li>`).join('')}</ul>` +
    (lines.length > n ? `<button class="morebtn" data-label="Ver las ${lines.length} razones">Ver las ${lines.length} razones</button>` : '') + '</div>';
}
function valueBar(q, lo, hi){
  const pos = x => ((x-lo)/(hi-lo))*100, zero = pos(0), a = Math.min(zero, pos(q)), w = Math.abs(pos(q) - zero);
  return `<div class="vbar" style="--z:${zero}%"><i style="left:${a}%;width:${Math.max(1,w)}%;background:${q>=0?'var(--good)':'var(--bad)'}"></i></div><small class="muted">${q>=0?'+':''}${q.toFixed(2)}</small>`;
}
/* tabla con las primeras N filas (más la tuya) y un botón para ver el resto */
function topTable(head, rows, rowHTML, n){
  const keep = new Set(rows.slice(0, n)); rows.forEach(o => { if (o.mine) keep.add(o); });
  const extra = rows.length - keep.size;
  return `<table>${head}${rows.map((o, i) => rowHTML(o, i, keep.has(o) ? '' : 'more')).join('')}</table>` +
    (extra > 0 ? `<button class="morebtn" data-label="Ver las ${rows.length}">Ver las ${rows.length}</button>` : '');
}
const LEGEND_POS = `<details class="legend" data-key="legendPos" data-def="0"><summary>¿Qué significan los números?</summary>
<ul><li><b>Valor</b>: cómo te va con cada opción contra la estrategia del rival, de −1 a +1, tras simular el turno muchas veces. 0 = igualado; ±0,1 ventaja pequeña; ±0,3 clara; ±0,5 o más grande (≈ un KO de diferencia).</li>
<li><b>Equil.</b>: con qué frecuencia jugaría esa opción la estrategia óptima. Si hay varias con %, a veces conviene mezclar para no ser predecible.</li>
<li><b>Pérdida</b> = valor de la mejor − valor de la tuya. Menos de 0,03 (o una jugada que la estrategia óptima usa) → correcta; menos de 0,20 → aceptable; de 0,20 a 0,35 → error; más → error grave. <b>Puntos</b>: 100 hasta 0,05 de pérdida y bajan hasta 0 en 0,50. La escala está comprobada con 160 partidas de jugadores de 1500+: por debajo de 0,20 la posición no empeora después de forma apreciable (es un matiz dentro del margen del cálculo); a partir de 0,20 sí.</li>
<li><b>Lo que esperaba el rival</b>: con qué frecuencia jugaría cada respuesta su estrategia óptima.</li>
<li>Diferencias de 0,03–0,05 son ruido de la simulación: fíjate en las razones del «¿Por qué?».</li></ul></details>`;

function ratingHTML(rt){
  if (!rt) return '';
  const up = rt.delta >= 0;
  return `<div class="rate"><span>Dificultad <b>${rt.difficulty}</b></span><span>${rt.area === 'preview' ? 'Rating de team preview' : 'Rating táctico'} <b>${rt.rating}</b> <em class="${up ? 'up' : 'down'}">${up ? '+' : ''}${rt.delta.toFixed(0)}</em></span><span class="muted">esperado ${rt.expected} puntos</span></div>`;
}
function showResult(r){
  if (r.seconds !== undefined) sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display='block';
  const box = $('#result'); box.style.display='block';
  const qs = r.options.map(o=>o.q), lo=Math.min(...qs,-0.1), hi=Math.max(...qs,0.1);
  const best = r.options.find(o => o.best), mineO = r.options.find(o => o.mine);
  const mood = r.tone === 'good' ? 'good' : r.tone === 'ok' ? 'ok' : 'bad';
  const said = {
    good: pickOf(['¡Bien visto!', '¡Eso es!', 'Buena lectura.'], POS.id) + (best && !best.mine ? ' Había otra igual de buena.' : ''),
    ok: r.prudente ? 'Discutible: tu jugada prepara el turno siguiente. ¿Rinde de verdad?' : 'Casi: la diferencia es pequeña.',
    bad: pickOf(['Uy, esta costaba.', 'Aquí se escapaba algo.', 'Ésta tenía trampa.'], POS.id),
  }[mood];
  const play = lbl => esc(lbl || '').split(' | ').map(x => `<div>${x.replace(/^([^:]+):/, '<b>$1:</b>')}</div>`).join('');
  let h = rooHTML(said, mood, 60) +
    `<div class="vrow"><span class="vbadge ${r.tone}">${esc(r.tone === 'bad' ? r.verdict : r.verdict.split(':')[0])}</span>
      <span class="muted"><b>${r.points}</b> puntos${flagsHTML({endgame:r.endgame})}</span></div>`;
  if (best && !best.mine) h += `<div class="vplays"><div class="vp best"><span>Mejor jugada</span>${play(best.label)}</div><div class="vp"><span>Tu jugada</span>${play(mineO && mineO.label)}</div></div>`;
  const why = (r.why || []).filter(l => !/^La mejor jugada era/.test(l));
  h += `<h4 class="whyhead">Por qué</h4><div class="sumwhy">${whyShort(why, 2)}</div>${reviewHTML(r.review)}
    <div class="row vnext"><button class="btn primary" data-next>${SESSION && SESSION.active ? 'Siguiente ▸' : 'Siguiente posición ▸'}</button><span class="muted">Intro = siguiente</span></div>
    <h4 class="dethead">Detalles</h4>`;
  h += sec('opts', 'Tus opciones', topTable(
    r.endgame ? '<tr><th>Opción</th><th style="width:100px">Valor 1 turno</th><th style="width:130px">Ganas (hasta el final)</th><th style="width:52px">Equil.</th></tr>'
           : '<tr><th>Opción</th><th style="width:110px">Valor</th><th style="width:52px">Equil.</th></tr>', r.options,
    (o, i, cls) => `<tr class="${cls} ${o.mine?'mine':''} ${o.best?'best':''}"><td>${o.best?'★ ':''}${esc(o.label)}${o.mine?' <b style="color:var(--gold)">(tú)</b>':''}</td>
      <td>${valueBar(o.q, lo, hi)}</td>${r.endgame ? `<td>${o.q2 === undefined ? '<small style="color:var(--muted)">—</small>' : `<div class="pbar"><div class="vbar"><i style="left:0;width:${Math.round((o.q2 + 1) * 50)}%;background:${o.q2 >= 0 ? 'var(--good)' : 'var(--bad)'}"></i></div><small>${Math.round((o.q2 + 1) * 50)} %</small></div>`}</td>` : ''}
      <td>${Math.round(((r.endgame && o.eq2 !== undefined) ? o.eq2 : o.eq)*100)}%</td></tr>`, 5), false, `${r.options.length} jugadas valoradas`).replace('data-key="opts"', 'data-key="opts2"');
  if (r.core) {
    const C = r.core, all = C.m.flat(), lo3 = Math.min(...all), hi3 = Math.max(...all);
    const cell = v => { const t = hi3 > lo3 ? (v - lo3) / (hi3 - lo3) : 0.5; const c = v >= 0 ? `rgba(63,208,127,${0.12 + 0.4 * Math.min(1, v / Math.max(0.01, hi3))})` : `rgba(242,95,92,${0.12 + 0.4 * Math.min(1, v / Math.min(-0.01, lo3))})`;
      return `<td class="cm" style="background:${c}">${v >= 0 ? '+' : ''}${v.toFixed(2)}</td>`; };
    h += sec('core', 'La matriz de la decisión', `<div class="mxwrap"><table class="coremx"><tr><th>Tu jugada · frecuencia óptima</th>${C.cols.map(c => `<th title="${esc(c.label)}">${esc(c.label)}<small>${Math.round(c.p * 100)} %</small></th>`).join('')}</tr>` +
      C.rows.map((rw, i) => `<tr class="${rw.mine ? 'mine' : ''}"><td>${rw.best ? '★ ' : ''}${esc(rw.label)}${rw.mine ? ' <b style="color:var(--gold)">(tú)</b>' : ''} <small class="muted">${Math.round(rw.p * 100)} %</small></td>${C.m[i].map(cell).join('')}</tr>`).join('') +
      `</table></div><p class="note">Filas: tus jugadas y con qué frecuencia las juega la estrategia óptima. Columnas: lo que puede hacer él (y cuánto lo juega la suya). Casillas: cómo te va (−1 a +1). Si ninguna fila es la mejor en todas las columnas, no hay jugada segura: hay que leerle o mezclar en esas proporciones.</p>`,
      false, `${C.rows.filter(x => x.p >= 0.15).length} jugadas en la mezcla`);
  }
  if ((r.experiencia || []).length) {
    const ex = r.experiencia;
    h += sec('exp', 'Lo que suelen jugar los jugadores fuertes aquí', `<table>${ex.map(e => `<tr><td>${esc(e.label)}</td><td style="width:120px"><div class="pbar"><div class="vbar"><i style="left:0;width:${e.p}%;background:var(--gold)"></i></div><small>${e.p}%</small></div></td></tr>`).join('')}</table>
      <p class="note">Aprendido de miles de decisiones de jugadores de 1500+. No es el cálculo: es la «experiencia». Cuando el cálculo ve una diferencia clara manda el cálculo; en jugadas casi iguales, o con beneficio a largo plazo (cambiar, proteger, preparar), pesa también esto.</p>`,
      false, `${ex[0].p} %: ${esc(ex[0].label)}`);
  }
  const top = r.expected[0];
  h += sec('expected', 'Lo que esperaba el rival', `<table>${r.expected.slice(0,5).map(e => `<tr><td>${esc(e.label)}</td><td style="width:120px"><div class="pbar"><div class="vbar"><i style="left:0;width:${Math.round(e.p*100)}%;background:var(--blue)"></i></div><small>${Math.round(e.p*100)}%</small></div></td></tr>`).join('')}</table>`,
    false, top ? `${Math.round(top.p*100)} %: ${esc(top.label)}` : '');
  h += LEGEND_POS;
  box.innerHTML = h;
  wireResult(box);
  const nx = box.querySelector('[data-next]'); if (nx) nx.onclick = () => $('#newBtn').click();
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function who(ident){ const mine = ident.startsWith('p1'); return (mine?'Tu ':'El rival ') + ident.split(': ').slice(1).join(': '); }
function pct(hp){ const m = /^(\d+)\/(\d+)/.exec(hp||''); return m ? Math.round(100*(+m[1])/(+m[2])) : (hp&&hp.startsWith('0')?0:null); }
function elFor(ident, cls){ const s = ident.startsWith('p1')?0:1, slot = ident[2]==='a'?0:1; return document.querySelector(`.${cls}[data-side="${s}"][data-slot="${slot}"]`); }
function replay(el, cls){ if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function floatText(mon, text, kind){
  if (!mon) return;
  const f = document.createElement('div'); f.className = `float ${kind}`; f.textContent = text;
  const me = mon.classList.contains('me');
  const left = parseFloat(getComputedStyle(mon).left), bottom = parseFloat(getComputedStyle(mon).bottom);
  f.style.left = left + 'px'; f.style.top = (381 - bottom - (me ? 150 : 100)) + 'px';
  $('#mons').appendChild(f); setTimeout(() => f.remove(), 1200);
}
async function playTurn(events, reply, header){
  if (PANE !== 'log' && window.innerWidth > 1180) showPane('log');
  const L = $('#log');
  const add = (html, c='') => { const p=document.createElement('p'); if(c) p.className=c; p.innerHTML=html; L.appendChild(p); L.scrollTop=L.scrollHeight; };
  const say = html => setStatus(html);
  add(header || 'Simulación del turno', 'turn');
  if (reply) add(`<span class="dim">El rival juega su respuesta más probable: ${esc(reply)}</span>`);
  for (const e of events) {
    const t = e[0];
    if (t==='turn' || t==='upkeep') continue;
    if (t==='move') {
      const txt = `<span class="big">${esc(who(e[1]))}</span> usa <b>${esc(e[2])}</b>!`;
      add(txt); say(txt);
      replay(elFor(e[1],'mon'), e[1].startsWith('p1') ? 'lunge-me' : 'lunge-foe'); await sleep(650);
    }
    else if (t==='-damage' || t==='-heal') {
      const p = pct(e[2]); const st = elFor(e[1],'stat'), mon = elFor(e[1],'mon');
      let prev = null;
      if (st && p!==null) { const i=st.querySelector('.bar>i'); prev = parseFloat(i.style.width); i.style.width=p+'%'; i.style.backgroundColor=hpColor(p); st.querySelector('.hpt').textContent = p+'%'; }
      if (t==='-damage') replay(mon, 'hit');
      if (prev !== null && p !== null && prev !== p) floatText(mon, `${p>prev?'+':'−'}${Math.abs(Math.round(p-prev))}%`, p>prev?'heal':'dmg');
      const from = e[3] && e[3].startsWith('[from]') ? ` <span class="dim">(${esc(e[3].slice(7))})</span>` : '';
      add(`${esc(who(e[1]))} ${t==='-damage'?'baja':'sube'} al <b>${p}%</b>${from}`, 'dim'); await sleep(600);
    }
    else if (t==='faint') { const mon=elFor(e[1],'mon'); if(mon) mon.classList.add('fainted'); const st=elFor(e[1],'stat'); if(st) st.style.opacity=.35;
      const txt=`¡${esc(who(e[1]))} se ha debilitado!`; add(`<b class="ko">${txt}</b>`); say(txt); await sleep(700); }
    else if (t==='-supereffective') { add('¡Es muy eficaz!','se'); say('¡Es muy eficaz!'); }
    else if (t==='-resisted') add('No es muy eficaz…','dim');
    else if (t==='-immune') add(`No afecta a ${esc(who(e[1]))}…`,'dim');
    else if (t==='-crit') { add('¡Un golpe crítico!','se'); say('¡Un golpe crítico!'); }
    else if (t==='-miss') add(`¡${esc(who(e[1]))} ha fallado!`,'dim');
    else if (t==='-fail') add('¡Pero ha fallado!','dim');
    else if (t==='-activate' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) add(`¡${esc(who(e[1]))} se protege!`,'dim');
    else if (t==='-activate' && /Psychic Terrain/.test(e[2]||'')) { const txt = `¡El Campo Psíquico protege a ${esc(who(e[1]).replace(/^Tu |^El rival /,''))}!`; add(`<b>${txt}</b>`); say(txt); }
    else if (t==='-singleturn' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) add(`${esc(who(e[1]))} se prepara para protegerse.`,'dim');
    else if (t==='-mega') { const txt=`¡${esc(who(e[1]))} ha megaevolucionado!`; add(`<b style="color:#c79bff">${txt}</b>`); say(txt); await sleep(300); }
    else if (t==='detailschange') {
      const mon = elFor(e[1],'mon'), name = e[2].split(',')[0];
      if (mon) { mon.innerHTML=''; mon.appendChild(spriteImg(monFromName(name), e[1].startsWith('p1'))); replay(mon,'megaflash'); }
      const st = elFor(e[1],'stat'); if (st) st.querySelector('.name').textContent = name;
      await sleep(700);
    }
    else if (t==='switch' || t==='drag') {
      const name = e[2].split(',')[0], p = pct(e[3]);
      const mon = elFor(e[1],'mon'), st = elFor(e[1],'stat');
      if (mon) { mon.classList.remove('fainted'); mon.innerHTML=''; mon.appendChild(spriteImg(monFromName(name), e[1].startsWith('p1'))); replay(mon,'enter'); }
      if (st) { st.style.opacity=1; st.querySelector('.name').textContent=name; const i=st.querySelector('.bar>i'); i.style.width=(p??100)+'%'; i.style.backgroundColor=hpColor(p??100); st.querySelector('.hpt').textContent=(p??100)+'%'; }
      const txt = `${e[1].startsWith('p1')?'¡Adelante,':'El rival saca a'} <b>${esc(name)}</b>!`;
      add(txt); say(txt); await sleep(650);
    }
    else if (t==='cant' && (e[2]||'').startsWith('ability:') && (e[4]||'').startsWith('[of]')) {
      const txt = `¡${esc(who(e[1]))} bloquea el ${esc(e[3])} con ${esc(e[2].slice(9))}!`; add(`<b>${txt}</b>`); say(txt); }
    else if (t==='cant') add(`${esc(who(e[1]))} no puede moverse (${esc(e[2])}).`,'dim');
    else if (t==='-boost' || t==='-unboost') add(`${esc(who(e[1]))}: ${t==='-boost'?'+':'-'}${e[3]} ${ES.boost[e[2]]||e[2]}`,'dim');
    else if (t==='-status') add(`${esc(who(e[1]))} queda ${ES.status[e[2]]||e[2]}.`,'dim');
    else if (t==='-weather' && !(e[2]||'').includes('upkeep') && e[1]!=='none') add(`El clima cambia: ${esc(ES.weather[e[1]]||e[1])}`,'dim');
    else if (t==='-fieldstart') add(`${esc((e[1]||'').replace('move: ',''))} empieza.`,'dim');
    else if (t==='-sidestart') add(`${esc((e[2]||'').replace('move: ',''))} en el lado ${e[1].startsWith('p1')?'tuyo':'rival'}.`,'dim');
    else if (t==='-enditem') add(`${esc(who(e[1]))} usa/pierde ${esc(e[2])}.`,'dim');
  }
  BUSY = false;
}
/* ---------------- explicación ---------------- */
const md = t => esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
function whyHTML(lines, title){
  if (!lines || !lines.length) return '';
  return `<div class="why"><h4>${esc(title || '¿Por qué?')}</h4><ul>${lines.map(l=>`<li>${md(l)}</li>`).join('')}</ul></div>`;
}
function verdictHTML(r, extra){
  return `<div class="verdict ${r.tone}"><div class="ring" style="--p:${r.points}"><span>${r.points}</span></div>
    <div class="vt"><b>${esc(r.verdict)}</b><small>${extra}</small></div></div>`;
}

/* leyenda de los números del team preview */
const LEGEND_TP = `<details class="legend" id="legendTP"><summary>¿Qué significan los números?</summary>
<h5>Valor (+0,57, −0,21…)</h5>
<p>Cómo va el combate <b>tras el primer turno</b> con ese lead, de −1 a +1. La app monta la partida con tus leads y los 2 de atrás más lógicos contra cada lead probable del rival, simula el turno 1 (unas 6 jugadas tuyas contra 6 suyas, varias veces cada una por críticos, velocidad y fallos) y puntúa cómo queda: vida restante, debilitados, estados, cambios de características y Viento Afín, Espacio Raro o pantallas. Supone que los dos jugáis el turno de forma óptima, sin adivinar la jugada del otro, y hace la media según lo probable que es cada lead suyo.</p>
<ul><li><b>0</b>: igualado · <b>±0,1</b>: ventaja pequeña · <b>±0,3</b>: clara · <b>±0,5 o más</b>: grande</li>
<li>Referencia: <b>+0,55 ≈ ir un KO por delante</b> tras el turno 1.</li>
<li>No es una probabilidad de ganar. Solo ve el primer turno: un plan que rinde en el turno 3 cuenta solo en parte.</li></ul>
<h5>Columnas «Tú» y «Mejor»</h5>
<p>El mismo valor contra <b>un lead suyo concreto</b>, con tu pareja y con la mejor. Ahí ves contra qué lead del rival pierdes más.</p>
<h5>Golpes graves (1,6)</h5>
<p>Cuántas veces un Pokémon de su lead puede quitarle <b>la mitad de la vida o más</b> a uno de tus dos leads <b>con un solo ataque</b>. Por cada lead suyo hay 4 cruces posibles (sus 2 contra tus 2), así que va de 0 a 4, con la media según la probabilidad de cada lead suyo. <b>Cuanto más bajo, menos debilidades.</b></p>
<ul><li>Daño real del simulador: Megas evolucionadas, tirada media y precisión del ataque; sin críticos, clima, campos ni Intimidación.</li>
<li>Es orientativo y no decide el ranking: el mejor lead puede recibir más golpes graves si a cambio pega más fuerte o es más rápido; eso ya lo recoge el valor.</li></ul>
<h5>Probabilidad de sus leads (51 %, «lead 100 %»)</h5>
<p>Es una <b>estimación</b>, no datos de uso reales. Puntúa cada pareja del rival por lo bien que encaja contra tu equipo (cobertura, amenazas, velocidad) y por su sinergia: Fake Out, Viento Afín, clima con quien lo aprovecha, Espacio Raro, Indeedee… El porcentaje de cada carta es la suma de las parejas en las que aparece; «lead 100 %» es que sale en todos los leads probables.</p>
<h5>Pérdida, puntos y veredicto</h5>
<ul><li><b>Pérdida</b> = valor del mejor lead − valor del tuyo (p. ej. +0,57 − 0,47 = 0,10).</li>
<li><b>Puntos</b> = 100 × (1 − pérdida / 0,4): con 0,10 de pérdida, 75 puntos; con 0,4 o más, 0.</li>
<li><b>Veredicto</b>: menos de 0,03 → correcto (mínimo 90 puntos) · menos de 0,10 → aceptable · 0,10 o más → mejorable.</li></ul>
<p class="muted">Con diferencias de 0,02–0,03 los dos leads son prácticamente equivalentes (las simulaciones tienen algo de ruido). Fíjate más en el puesto del ranking y en el «¿Por qué?» que en la cifra exacta.</p>
</details>`;
