/* RooBot · posiciones: pedir una, confirmar, veredicto y explicación. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- flujo ---------------- */
function setStatus(html, spin){ $('#status').innerHTML = (spin?'<span class="spin"></span>':'<span class="arrow">▸</span>') + `<span>${html}</span>`; }
const MODES = {
  inicio:  {t: 'Inicio', d: ''},
  libre:   {t: 'Entrenamiento libre', d: ''},
  ajustes: {t: 'Ajustes', d: ''},
  info:    {t: 'Información', d: ''},
  medallas: {t: 'Medallas', d: ''},
  consulta: {t: 'Consulta', d: ''},
  fondos:  {t: 'Fondo del combate', d: ''},
  sync:    {t: 'Sincronizar', d: ''},
  sesion:  {t: 'Sesión de hoy', d: '', b: 'Siguiente ▸'},
  progreso: {t: 'Mi progreso', d: '', b: 'Actualizar'},
  estado:  {t: 'Estado de la app', d: 'Ajustes y lo que mide la app de sí misma.', b: 'Actualizar'},
  mixto:   {t: 'Posiciones', d: 'Elige la jugada de tus dos Pokémon.', b: 'Nueva posición'},
  lead:    {t: 'Posiciones', d: 'Turno 1: qué hacen tus leads.', b: 'Nueva posición'},
  medio:   {t: 'Posiciones', d: 'Un turno del medio de la partida.', b: 'Nueva posición'},
  final:   {t: 'Posiciones', d: 'Final: calculado hasta el último turno.', b: 'Nueva posición'},
  preview: {t: 'Team preview', d: 'Elige tus 4: los 2 primeros salen de lead.', b: 'Nuevo team preview'},
  repaso:  {t: 'Repasar errores', d: 'Las posiciones que fallaste.', b: 'Siguiente error'},
  focus:   {t: 'Punto débil', d: 'Posiciones donde importa lo que más fallas.', b: 'Nueva posición'},
  amenaza: {t: 'Contra amenazas', d: 'Posiciones contra equipos con lo que más castiga a tu equipo.', b: 'Nueva posición'},
  quiz:    {t: 'Velocidades y daños', d: '¿Quién se mueve antes? ¿Te deja KO?', b: 'Nueva pregunta'},
  replay:  {t: 'Tus partidas', d: 'Se buscan solas en Showdown; también puedes pegar una.', b: 'Actualizar'},
  revision: {t: 'Revisar la app', d: 'Tú decides quién tiene razón.', b: 'Siguiente desacuerdo'},
  plan:    {t: 'Mi equipo', d: 'Con qué equipo entrenas, cómo juega y su hoja para el torneo.', b: 'Ver la ficha'},
};
const PHASES = ['mixto', 'lead', 'medio', 'final'];
const PHASE = 'mixto';     // la app elige la fase: busca las posiciones donde más cuesta equivocarse
// qué botón del menú se marca en cada modo (en la sesión de hoy, siempre «Entrenar»)
const NAV_OF = {mixto: 'libre', lead: 'libre', medio: 'libre', final: 'libre', critica: 'libre', posiciones: 'libre',
  preview: 'libre', repaso: 'libre', focus: 'libre', amenaza: 'libre', quiz: 'libre',
  sesion: 'inicio', weak: 'progreso', revision: 'ajustes', estado: 'ajustes', fondos: 'ajustes', sync: 'ajustes'};
/* entrenar contra una amenaza de la ficha: posiciones contra equipos que la llevan */
let THREAT = null;
function rivalFor(){
  // contra una amenaza, el mismo equipo rival mientras dure: así la siguiente posición ya está preparada
  if (THREAT && THREAT.equipos.length) return THREAT.elegido || (THREAT.elegido = THREAT.equipos[Math.floor(Math.random() * THREAT.equipos.length)]);
  return $('#rival').value;
}
/* «Contra amenazas» suelto: las 3 amenazas principales de la ficha de tu equipo, una tras otra */
let AMZ_I = 0;
/* «Posiciones» del entrenamiento libre (v52): además de decisiones críticas, de vez en cuando una de tu punto débil
   (1 de cada 4, si ya hay datos) o contra tus amenazas (1 de cada 4, si ya tienes la ficha). Antes eran tres modos. */
let MEZCLA = false, VAR_INFO = null;
async function infoVariantes(){
  const team = $('#team').value;
  if (VAR_INFO && VAR_INFO.team === team && Date.now() - VAR_INFO.t < 600000) return VAR_INFO;
  const info = {team, t: Date.now(), peor: null, amenazas: []};
  try { info.peor = (await api('/api/weak')).peor; } catch(e){}
  try {
    const f = await api('/api/ficha/start', {team, solo_cache: true});
    for (const a of f.ready ? (f.ficha.amenazas || []).slice(0, 3) : []) {
      const r = await api('/api/rivales_con?especie=' + encodeURIComponent(a.base || a.foe));
      if (r.equipos.length) info.amenazas.push({especie: a.foe, equipos: r.equipos});
    }
  } catch(e){}
  return VAR_INFO = info;
}
async function elegirVariante(){
  const v = await infoVariantes(), r = Math.random();
  if (v.peor && r < 0.25) return {k2: 'focus:' + v.peor.cat};
  if (v.amenazas.length && r < 0.5) {
    const a = v.amenazas[Math.floor(Math.random() * v.amenazas.length)];
    // el mismo rival un rato (así la siguiente contra él ya está preparada)
    a.elegido = a.elegido && Math.random() < 0.7 ? a.elegido : a.equipos[Math.floor(Math.random() * a.equipos.length)];
    return {k2: 'mixto', rival: a.elegido, amenaza: a.especie};
  }
  return null;
}
async function prepAmenaza(){
  try {
    const f = await api('/api/ficha/start', {team: $('#team').value, solo_cache: true});
    const top = f.ready ? (f.ficha.amenazas || []).slice(0, 3) : [];
    if (!top.length) {
      $('#resultCard').style.display = 'none';
      overlay(`<div class="ball"></div><b>Primero, la ficha de tu equipo</b><p>Las amenazas salen de la ficha: ábrela una vez en «Mi equipo» (tarda un minuto) y vuelve.</p><button class="btn primary" onclick="goNav('plan')">Ir a Mi equipo</button>`);
      setStatus('Abre la ficha de tu equipo en «Mi equipo».');
      return false;
    }
    for (let n = 0; n < top.length; n++) {
      const a = top[AMZ_I++ % top.length];
      const r = await api('/api/rivales_con?especie=' + encodeURIComponent(a.base || a.foe));
      if (r.equipos.length) { THREAT = r; return true; }
    }
  } catch(e){ setStatus(ic('alerta') + ' ' + esc(e.message)); return false; }
  setStatus('No hay equipos del metajuego con tus amenazas: prueba con otro equipo.');
  return false;
}
function threatNote(){
  return THREAT ? `<p class="threat">${ic('escudo')} Contra equipos con <b>${esc(THREAT.especie)}</b>, una amenaza de tu equipo.</p>` : '';
}
function goNav(k, phase, keepThreat){
  relojStop();
  FOCO_FORZADO = null;            // «Practicar» del consejo del día: sólo hasta que cambias de sección
  if (!keepThreat && k !== 'amenaza') THREAT = null;
  if (SESSION && SESSION.active && k !== 'sesion') SESSION.awaiting = false;   // fuera de la sesión: no cuenta
  if (k === 'inicio') return showHome();
  if (k === 'libre') return showLibre();
  if (k === 'ajustes') return showAjustes();
  if (k === 'info') return showInfo();
  if (k === 'fondos') return showFondos();
  if (k === 'sync') return showSync();
  if (k === 'medallas') return showMedallas();
  if (k === 'consulta') return showConsulta();
  leaveHome();
  if (k === 'sesion' && SESSION && SESSION.active) { sessionNext(); return; }
  if (k === 'weak') k = 'progreso';          // «Mi punto débil» está ahora dentro de «Mi progreso»
  if (k === 'critica') k = 'posiciones';     // todas las posiciones son ya decisiones críticas
  MEZCLA = k === 'posiciones';
  if (k === 'focus' || k === 'amenaza') { MEZCLA = true; k = 'posiciones'; }   // (modos de antes de la v52)
  $('#kind').value = k === 'posiciones' ? PHASE : k; newExercise();
}
function leaveHome(){
  if (!document.body.classList.contains('home')) return;
  document.body.classList.remove('home'); $('#homeCard').style.display = 'none'; showProgress(false);
}
function markNav(kind){
  const m = MODES[kind] || MODES.mixto;
  const nav = SESSION && SESSION.active ? 'inicio' : NAV_OF[kind] || kind;
  for (const b of document.querySelectorAll('#rail .nav')) b.classList.toggle('on', b.dataset.kind === nav);
  $('#modeTitle').textContent = m.t; $('#modeDesc').textContent = m.d;
  if (typeof topPk === 'function') topPk(kind);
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
  const hj = document.getElementById('tpHoja'); if (hj) hj.remove();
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
  if (kind === 'progreso') return enterProgress(false);
  if (kind === 'estado') return enterProgress(true);
  if (kind === 'revision') { showQuizMode(false); showReplayMode(false); showPlanMode(false); showProgress(false); return nextRevision(); }
  if (kind === 'sesion') return enterSession();
  showProgress(false);
  showPlanMode(false);
  showQuizMode(false); showReplayMode(false); delete $('#log').dataset.quiz;
  if (kind === 'preview') return newPreview();
  if (kind === 'amenaza' && !(SESSION && SESSION.active) && !(await prepAmenaza())) return;
  BUSY = true; $('#newBtn').disabled = true;
  const repaso = kind === 'repaso';
  setStatus(repaso ? 'Buscando un error para repasar…' : kind === 'focus' ? 'Buscando una posición…' : 'Buscando una posición…', true);
  overlay(repaso ? '<div class="ball spin"></div><b>Recuperando un error…</b><p>Te lo planteo otra vez, sin decirte qué elegiste.</p>'
                 : '<div class="ball spin"></div><b>Preparando el combate…</b><p>Jugando partidas internas hasta dar con una posición en la que equivocarse cueste.</p>');
  $('#resultCard').style.display='none';
  try {
    // punto débil: el de ahora (lo elige el servidor); «contra amenazas» son posiciones normales contra esos equipos
    let k2 = kind === 'focus' ? (FOCO_FORZADO ? 'focus:' + FOCO_FORZADO : SESSION && SESSION.active && FOCUS ? 'focus:' + FOCUS : 'focus') : kind === 'amenaza' ? 'mixto' : kind;
    let rival = rivalFor(), variante = null;
    if (!repaso && MEZCLA && kind === PHASE && !(SESSION && SESSION.active)) {
      variante = await elegirVariante();
      if (variante) { k2 = variante.k2; if (variante.rival) rival = variante.rival; }
    }
    if (kind === 'focus') { setStatus('Buscando una posición en la que importe lo que quieres entrenar…', true); }
    const r = repaso ? await api('/api/review_next', {})
                     : await api('/api/new', {team:$('#team').value, rival, kind: k2, realistic: OPT.realistic});
    if (variante && variante.amenaza) r.amenaza = variante.amenaza;
    if (!variante && MEZCLA) r.focus = null;
    if (r.kind === 'preview') { startPreview(r); $('#newBtn').disabled = false; return; }
    startPosition(r);
  } catch(e){
    overlay(`<div class="ball"></div><b>${repaso ? 'Nada que repasar' : 'No se pudo generar'}</b><p>${esc(e.message)}</p>`);
    setStatus(ic('alerta') + ' '+esc(e.message)); BUSY=false;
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
  return `<p>${ic('repetir')} Repaso de un error del ${esc(rv.fecha)}.</p>`;
}
function startPosition(r){
  $('#replayCard').style.display = 'none'; $('#controlsCard').style.display = ''; $('#fieldCard').style.display = '';
  TP = null; $('#tp').className = ''; $('#mons').style.display = '';
  POS = r; PICK=[null,null]; PEND=[null,null];
  drawField(); overlay(null); BUSY=false; drawControls();
  if (r.focus) { FOCUS = r.focus.cat; try { localStorage.setItem('vgclab.focus', FOCUS); } catch(e){} }
  $('#log').innerHTML = `<p class="turn">Turno ${POS.turn} · ${ES.kind[POS.kind]||POS.kind}</p>${flagsHTML(POS)}` + reviewIntro(POS.review) +
    (r.focus ? `<p>${ic('diana')} Entrenando: <b>${esc(r.focus.label)}</b>.</p>` : '') + threatNote() +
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
  setStatus('Se acabó el tiempo: se usa el primer movimiento de quien no había elegido.');
  $('#log').insertAdjacentHTML('beforeend', '<p class="bo3h">Se acabó el tiempo: se usó el primer movimiento de quien no había elegido.</p>');
  evaluate();
}
function reviewHTML(rv){
  if (!rv) return '';
  if (rv.guardado) return `<div class="rv saved">${ic('chincheta')} Guardado para repasar mañana.</div>`;
  if (!rv.repaso) return '';
  const a = rv.antes || {};
  const antes = a.eleccion ? ` La otra vez elegiste «${esc(a.eleccion)}».` : '';
  if (rv.dominado) return `<div class="rv ok">${ic('trofeo')} <b>¡Dominado!</b> Ya no volverá a salir.</div>`;
  if (rv.ok) return `<div class="rv ok">✓ <b>Repaso superado.</b> Vuelve en ${rv.proximo} días.</div>`;
  return `<div class="rv bad">✗ <b>Repaso fallado.</b>${antes} Vuelve mañana.</div>`;
}
async function evaluate(){
  if (BUSY) return; relojStop(); BUSY = true; drawControls();
  setStatus('Analizando la posición con el simulador (unos segundos)' +
            (POS.kind === 'final' ? ', y después el final hasta el último turno…' : '…'), true);
  const choice = PICK[0].choice + ', ' + PICK[1].choice;
  try {
    const r = await api('/api/evaluate', {id:POS.id, choice, label:jointLabel(), otraVez: !!POS.otraVez});
    await verCampo();
    await playTurn(r.events, r.reply, undefined, r.moveInfo);
    showResult(r);
    setStatus(`Pulsa <b>${esc($('#newBtn').textContent)}</b> para seguir.`); loadHistory();
  } catch(e){ setStatus(ic('alerta') + ' '+esc(e.message)); BUSY=false; drawControls(); }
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
function resumenHTML(lines, detalle){
  return `<div class="resumen">${(lines || []).map(l => `<p>${conIconos(md(l))}</p>`).join('')}</div>` +
    (detalle && detalle.length ? `<details class="detalle"><summary>Ver detalle</summary>${whyBody(detalle)}</details>` : '');
}
function whyBody(lines){ return lines && lines.length ? `<div class="why">${listBody(lines)}</div>` : ''; }
/* resumen: las primeras razones a la vista y el resto con «Ver todas» */
function whyShort(lines, n = 3){
  if (!lines || !lines.length) return '';
  return `<div class="why"><ul>${lines.map((l, i) => `<li${i >= n ? ' class="more"' : ''}>${md(l)}</li>`).join('')}</ul>` +
    (lines.length > n ? `<button class="morebtn" data-label="Ver las ${lines.length} razones">Ver las ${lines.length} razones</button>` : '') + '</div>';
}
function ratingHTML(rt){
  if (!rt) return '';
  const up = rt.delta >= 0;
  return `<div class="rate"><span>Dificultad <b>${rt.difficulty}</b></span><span>${rt.area === 'preview' ? 'Rating de team preview' : 'Rating táctico'} <b>${rt.rating}</b> <em class="${up ? 'up' : 'down'}">${up ? '+' : ''}${rt.delta.toFixed(0)}</em></span><span class="muted">esperado ${rt.expected} puntos</span></div>`;
}
/* v69: lo más probable que haga un jugador real (la experiencia), como información */
function probableHTML(r){
  const p = r.probable;
  if (!p || !p.label) return '';
  const lab = esc(p.label).split(' | ').filter(x => x.trim() && x.trim() !== 'pass').map(x => x.replace(/^([^:]+):/, '<b>$1:</b>')).join(' · ');
  return `<p class="probable"><span>Lo más probable que haga el rival</span> ${lab} <em>${Math.round(100 * p.p)} %</em></p>`;
}
function showResult(r){
  if (r.seconds !== undefined) sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display='block';
  const box = $('#result'); box.style.display='block';
  const mineO = r.options.find(o => o.mine);
  // v65: con riesgo, la recomendada es la más segura (no la de más valor)
  const R = r.riesgo, best = R ? {label: R.segura.label, mine: false} : r.options.find(o => o.best);
  const mood = r.tone === 'good' ? 'good' : r.tone === 'ok' ? 'ok' : 'bad';
  const said = R ? (R.franja === 'arriesgada' ? 'Buena, pero te expones: había una casi igual de buena y más segura.' : 'Arriesgas demasiado: si el rival te lee, lo pagas caro.') : {
    good: pickOf(['¡Bien visto!', '¡Eso es!', 'Buena lectura.'], POS.id) + (best && !best.mine ? ' Había otra igual de buena.' : ''),
    ok: r.dudosa ? 'Dudosa: mirando dos turnos no está claro que sea un error.' : r.prudente ? 'Discutible: tu jugada prepara el turno siguiente. ¿Rinde de verdad?' : 'Casi: la diferencia es pequeña.',
    bad: pickOf(['Uy, esta costaba.', 'Aquí se escapaba algo.', 'Ésta tenía trampa.'], POS.id),
  }[mood];
  const play = lbl => esc(lbl || '').split(' | ').map(x => `<div>${x.replace(/^([^:]+):/, '<b>$1:</b>')}</div>`).join('');
  let h = rooHTML(said, mood, 60) +
    `<div class="vrow"><span class="vbadge ${r.tone}">${esc(r.tone === 'bad' && !R ? r.verdict : r.verdict.split(':')[0])}</span>
      <span class="muted"><b>${r.points}</b> puntos${flagsHTML({endgame:r.endgame})}</span></div>`;
  if (best && !best.mine) h += `<div class="vplays"><div class="vp best"><span>${R ? 'La más segura' : 'Mejor jugada'}</span>${play(best.label)}</div><div class="vp"><span>Tu jugada</span>${play(mineO && mineO.label)}</div></div>`;
  h += riesgoHTML(r) + probableHTML(r);
  const why = (r.why || []).filter(l => !/^La mejor jugada era/.test(l));
  // el resumen (3 líneas como mucho); la mejor jugada ya está en su recuadro, así que no se repite
  const res = (r.resumen || why.slice(0, 2)).filter((l, i) => !(i === 0 && best && !best.mine && /^(Mejor|Algo mejor):/.test(l)));
  h += `<h4 class="whyhead">Por qué</h4>${resumenHTML(res, why)}${reviewHTML(r.review)}
    <div class="row vnext"><button class="btn primary" data-next>${SESSION && SESSION.active ? 'Siguiente ▸' : 'Siguiente posición ▸'}</button>${r.tone !== 'good' || POS.otraVez ? '<button class="btn" data-otra title="La misma posición: vuelve a elegir (no cuenta para el rating)">↺ Otra vez</button>' : ''}<span class="muted">Intro = siguiente${r.tone !== 'good' || POS.otraVez ? ' · R = otra vez' : ''}</span>${puedeDudar(r) ? `<button class="btn ghost duda-b" data-duda title="Guárdala para revisarla más a fondo en «Revisar la app → Mis dudas»">${ic('duda')} No me convence</button>` : ''}</div>`;
  box.innerHTML = h;
  const db = box.querySelector('[data-duda]');
  if (db) db.onclick = async () => {
    db.disabled = true;
    try {
      const a = await api('/api/duda', {id: POS.id});
      db.outerHTML = `<span class="duda-ok">${ic('dos')} En «Mis dudas»${a.stats && a.stats.pendientes > 1 ? ` (${a.stats.pendientes})` : ''}</span>`;
      setStatus('Guardada en «Mis dudas». La revisarás más a fondo desde el aviso de Entrenamiento libre (o en Revisar la app).');
    } catch(e){ db.disabled = false; setStatus(ic('alerta') + ' ' + esc(e.message)); }
  };
  wireResult(box);
  const nx = box.querySelector('[data-next]'); if (nx) nx.onclick = () => $('#newBtn').click();
  const ov = box.querySelector('[data-otra]'); if (ov) ov.onclick = otraVez;
}
/* v65: el peor caso de tu jugada frente al de la jugada segura (sólo si arriesgas de más) */
function riesgoHTML(r){
  const R = r.riesgo;
  if (!R || !R.tuya) return '';
  const lista = xs => xs.map(c => esc(c[0]) + (c[1] < 0.95 ? ` (${Math.round(100 * c[1])} %)` : '')).join(' y ');
  const caen = b => {
    const t = (b.caen || []).filter(c => c[2] === 'tuyo'), o = (b.caen || []).filter(c => c[2] === 'suyo');
    const partes = [];
    if (t.length) partes.push(`pierdes a <b>${lista(t)}</b>`);
    if (o.length) partes.push(`${o.length > 1 ? 'caen sus' : 'cae su'} ${lista(o)}`);
    return partes.length ? partes.join(' y ') : 'no cae nadie';
  };
  const fila = (t, b) => b ? `<div class="rg-f"><span>${t}</span><p>si el rival hace <i>${esc(b.respuesta)}</i> → ${caen(b)}</p></div>` : '';
  const pts = Math.round(50 * R.valor);
  return `<div class="rg ${R.franja}"><h4>${ic('alerta')} Peor caso <small>· si te leen, ${pts} puntos menos de opciones de ganar que con la segura</small></h4>
    ${fila('Tu jugada', R.tuya)}${fila('La segura', R.segura)}
    <p class="muted rg-n">${R.franja === 'arriesgada' ? 'Vale casi lo mismo de media, pero si el rival te lee pierdes más. No baja tu rating.'
      : 'Había una jugada casi igual de buena que no te expone así.'}</p></div>`;
}
/* v64: «No me convence» en los ejercicios de verdad (no en «otra vez», ni al revisar, ni en las propias dudas) */
function puedeDudar(r){ return !!(POS && POS.id && !POS.otraVez && !POS.rev && !POS.duda && r.seconds !== undefined); }
/* v54: repetir la misma posición (la de antes del turno), sin que cuente: ya has visto la solución */
function otraVez(){
  if (!POS || !POS.view || BUSY) return;
  $('#resultCard').style.display = 'none'; $('#result').style.display = 'none';
  startPosition(Object.assign({}, POS, {otraVez: true}));
  $('#log').insertAdjacentHTML('beforeend', '<p class="bo3h">↺ Otra vez: la misma posición. Esta no cuenta para tu rating.</p>');
  setStatus('Otra vez la misma posición: ¿qué harías ahora?');
}
addEventListener('keydown', e => {
  if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '') &&
      document.querySelector('#result [data-otra]') && $('#resultCard').style.display === 'block') { e.preventDefault(); otraVez(); }
});
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function who(ident){ const mine = ident.startsWith('p1'); return (mine?'Tu ':'El rival ') + ident.split(': ').slice(1).join(': '); }
function pct(hp){ const m = /^(\d+)\/(\d+)/.exec(hp||''); return m ? Math.round(100*(+m[1])/(+m[2])) : (hp&&hp.startsWith('0')?0:null); }
function elFor(ident, cls){ const s = ident.startsWith('p1')?0:1, slot = ident[2]==='a'?0:1; return document.querySelector(`.${cls}[data-side="${s}"][data-slot="${slot}"]`); }
/* animación de un Pokémon (golpe, embestida, Mega…). Se quitan las demás (si no, una tapa a la otra) y se alterna
   entre dos nombres de clase: así también se repite en la pantalla de arriba del modo doble pantalla, que sólo ve
   las clases y no que se quiten y se pongan en el mismo instante. */
const ANIMS = ['enter', 'hit', 'lunge-me', 'lunge-foe', 'megaflash', 'embiste', 'carga', 'tiembla'];
let FUERTE = false;          // el golpe que viene es muy eficaz o crítico: más grande y tiembla el campo
function replay(el, cls){
  if (!el) return;
  const b = el.dataset.alt === '1' ? '' : '-b';
  el.dataset.alt = b ? '1' : '0';
  for (const a of ANIMS) el.classList.remove(a, a + '-b');
  void el.offsetWidth; el.classList.add(cls + b);
}
/* en pantallas estrechas el campo está encima de los botones: antes de jugar el turno se sube a verlo
   (si no, las animaciones pasan fuera de la pantalla y luego se salta al resultado) */
async function verCampo(){
  const f = $('#fieldCard');
  if (!f || f.offsetParent === null) return;               // modo doble pantalla (abajo): el campo está arriba
  const r = f.getBoundingClientRect();
  if (r.top >= 0 && r.bottom <= innerHeight + 4) return;
  f.scrollIntoView({behavior: 'smooth', block: r.height > innerHeight ? 'start' : 'center'});
  await sleep(450);
}
/* ---------------- efectos de los ataques (v49) ----------------
   Todo va con clases y estilos en línea (no con element.animate): así también se ven en la pantalla de arriba
   del modo doble pantalla, que recibe copias del campo. Coordenadas: las del campo (640 × 381). */
let FX_COLOR = '#ffffff';
const PROTEGE = /Protect|Detect|Shield|Bunker|Obstruct|Silk Trap|Bulwark|Max Guard/;
function fxLayer(){
  let l = document.querySelector('#stage #fx');
  if (!l) { l = document.createElement('div'); l.id = 'fx'; $('#stage').appendChild(l); }
  return l;
}
function centroDe(mon){
  if (!mon) return null;
  const h = mon.offsetHeight, me = mon.classList.contains('me');
  return {x: mon.offsetLeft, y: me ? mon.offsetTop + h - h * 1.45 / 2 : mon.offsetTop + h / 2, me};
}
function fxDiv(cls, p, color, ms, html = ''){
  if (!p) return null;
  const d = document.createElement('div'); d.className = 'fx ' + cls;
  d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; d.style.setProperty('--c', color);
  if (html) d.innerHTML = html;
  fxLayer().appendChild(d); setTimeout(() => d.remove(), ms);
  return d;
}
function fxEn(p, cls, color, ms = 600){
  if (cls === 'golpe') return fxImpacto(p, color, false);
  if (cls === 'escudo') return fxDiv('escudo', p, color, 1000, '<i></i><i></i>');
  return fxDiv(cls, p, color, ms);
}
/* el golpe: destello, onda y chispas que salen hacia fuera */
function fxImpacto(p, color, fuerte){
  const chispas = Array.from({length: 10}, (_, i) => `<b style="--a:${i * 36 + (i % 2) * 14}deg;--d:${48 + (i % 3) * 18}px"></b>`).join('');
  fxDiv('impacto' + (fuerte ? ' fuerte' : ''), p, color, 750, `<i class="flash"></i><i class="onda"></i>${chispas}`);
}
/* el Pokémon se lanza hacia su objetivo (75 % del camino), choca y vuelve */
function embestir(atk, de, a){
  if (!atk || !de || !a) return replay(atk, atk && atk.classList.contains('me') ? 'lunge-me' : 'lunge-foe');
  const k = de.me ? 1.45 : 1;                      // los tuyos están ampliados: el desplazamiento va en su escala
  atk.style.setProperty('--dx', ((a.x - de.x) * 0.75 / k).toFixed(1) + 'px');
  atk.style.setProperty('--dy', ((a.y - de.y) * 0.75 / k).toFixed(1) + 'px');
  replay(atk, 'embiste');
}
async function fxAtaque(e, info){
  const atk = elFor(e[1], 'mon'), dst = e[3] && /^p[12][ab]: /.test(e[3]) ? elFor(e[3], 'mon') : null;
  const mi = (info || {})[e[2]] || {};
  FX_COLOR = TYPE_COLORS[mi.type] || '#ffffff';
  if (atk) atk.style.setProperty('--c', FX_COLOR);
  const de = centroDe(atk), a = dst && dst !== atk ? centroDe(dst) : null;
  if (PROTEGE.test(e[2] || '')) return;            // el escudo sale con -singleturn
  if (mi.category === 'Status') {
    replay(atk, 'carga'); fxDiv('resplandor', de, FX_COLOR, 600, '<i></i>');
    fxDiv('aura', a || de, FX_COLOR, 950, '<i></i><i></i><i></i>');
    await sleep(650); return;
  }
  if (mi.category === 'Special' && de && a) {
    // se carga de energía y dispara: un proyectil grande con estela, en arco hasta el objetivo
    replay(atk, 'carga'); fxDiv('resplandor', de, FX_COLOR, 600, '<i></i>'); await sleep(260);
    // el proyectil se mueve con transform (lo hace la tarjeta gráfica, sin tirones): sale del atacante y, en arco, llega
    const alto = {x: (de.x + a.x) / 2 - de.x, y: Math.min(de.y, a.y) - 55 - de.y}, fin = {x: a.x - de.x, y: a.y - de.y};
    const bolas = [0, 1, 2, 3].map(i => {
      const d = fxDiv('orbe' + (i ? ' estela' : ''), de, FX_COLOR, 900, '<i></i>');
      if (d) { d.style.setProperty('--n', i); d.style.transitionDelay = (i * 45) + 'ms'; }
      return d;
    }).filter(Boolean);
    await sleep(40);
    for (const d of bolas) d.style.transform = `translate(${alto.x}px,${alto.y}px)`;
    await sleep(210);
    for (const d of bolas) d.style.transform = `translate(${fin.x}px,${fin.y}px)`;
    await sleep(230);
    for (const d of bolas) d.classList.add('fin');
    return;
  }
  embestir(atk, de, a);
  await sleep(310);                                // el choque: justo cuando llega
}
function floatText(mon, text, kind){
  if (!mon) return;
  const f = document.createElement('div'); f.className = `float ${kind}`; f.textContent = text;
  const me = mon.classList.contains('me');
  const left = parseFloat(getComputedStyle(mon).left), bottom = parseFloat(getComputedStyle(mon).bottom);
  f.style.left = left + 'px'; f.style.top = (381 - bottom - (me ? 150 : 100)) + 'px';
  $('#mons').appendChild(f); setTimeout(() => f.remove(), 1200);
}
async function playTurn(events, reply, header, info){
  // mientras se ve el turno, lo que la app calcula en segundo plano se aparta (si no, quita procesador y da tirones)
  api('/api/quieto', {on: true}).catch(() => {});
  try { return await jugarTurno(events, reply, header, info); }
  finally { api('/api/quieto', {on: false}).catch(() => {}); }
}
async function jugarTurno(events, reply, header, info){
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
      await fxAtaque(e, info); await sleep(250);
    }
    else if (t==='-damage' || t==='-heal') {
      const p = pct(e[2]); const st = elFor(e[1],'stat'), mon = elFor(e[1],'mon');
      let prev = null;
      if (st && p!==null) { const i=st.querySelector('.bar>i'); prev = parseFloat(i.style.width); i.style.width=p+'%'; i.style.backgroundColor=hpColor(p); { const t = st.querySelector('.pct') || st.querySelector('.hpt'); if (t) t.textContent = p+'%'; } }
      if (t==='-damage') {
        replay(mon, 'hit');
        if (!(e[3] || '').startsWith('[from]')) { fxImpacto(centroDe(mon), FX_COLOR, FUERTE); if (FUERTE) replay($('#stage'), 'tiembla'); }
        FUERTE = false;
      }
      if (prev !== null && p !== null && prev !== p) floatText(mon, `${p>prev?'+':'−'}${Math.abs(Math.round(p-prev))}%`, p>prev?'heal':'dmg');
      const from = e[3] && e[3].startsWith('[from]') ? ` <span class="dim">(${esc(e[3].slice(7))})</span>` : '';
      add(`${esc(who(e[1]))} ${t==='-damage'?'baja':'sube'} al <b>${p}%</b>${from}`, 'dim'); await sleep(600);
    }
    else if (t==='faint') { const mon=elFor(e[1],'mon'); if(mon) mon.classList.add('fainted'); const st=elFor(e[1],'stat'); if(st) st.style.opacity=.35;
      const txt=`¡${esc(who(e[1]))} se ha debilitado!`; add(`<b class="ko">${txt}</b>`); say(txt); await sleep(700); }
    else if (t==='-supereffective') { FUERTE = true; add('¡Es muy eficaz!','se'); say('¡Es muy eficaz!'); }
    else if (t==='-resisted') add('No es muy eficaz…','dim');
    else if (t==='-immune') add(`No afecta a ${esc(who(e[1]))}…`,'dim');
    else if (t==='-crit') { FUERTE = true; add('¡Un golpe crítico!','se'); say('¡Un golpe crítico!'); }
    else if (t==='-miss') add(`¡${esc(who(e[1]))} ha fallado!`,'dim');
    else if (t==='-fail') add('¡Pero ha fallado!','dim');
    else if (t==='-activate' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) { add(`¡${esc(who(e[1]))} se protege!`,'dim'); fxEn(centroDe(elFor(e[1],'mon')), 'escudo', '#7fd4ff', 900); }
    else if (t==='-activate' && /Psychic Terrain/.test(e[2]||'')) { const txt = `¡El Campo Psíquico protege a ${esc(who(e[1]).replace(/^Tu |^El rival /,''))}!`; add(`<b>${txt}</b>`); say(txt); }
    else if (t==='-singleturn' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) { add(`${esc(who(e[1]))} se prepara para protegerse.`,'dim'); fxEn(centroDe(elFor(e[1],'mon')), 'escudo', '#7fd4ff', 900); await sleep(300); }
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
      if (st) { st.style.opacity=1; st.querySelector('.name').textContent=name; const i=st.querySelector('.bar>i'); i.style.width=(p??100)+'%'; i.style.backgroundColor=hpColor(p??100); { const t = st.querySelector('.pct') || st.querySelector('.hpt'); if (t) t.textContent=(p??100)+'%'; } }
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
