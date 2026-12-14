/* RooBot · sesión guiada y Mi progreso. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- sesión guiada ---------------- */
let SESSION = null;
// unos 15 minutos: tus errores, tu punto débil, tus amenazas (de la ficha de tu equipo), posiciones, un team preview y velocidades
const SESS_PLAN = [['repaso', 4], ['focus', 2], ['amenaza', 2], ['mixto', 3], ['preview', 1], ['quiz', 4]];
const SESS_NAMES = {repaso: 'Tus errores pendientes', focus: 'Tu punto débil', amenaza: 'Contra tus amenazas', mixto: 'Posiciones críticas',
  critica: 'Posiciones críticas', preview: 'Team preview completo', quiz: 'Velocidades y daños'};
function showSessionCard(on){
  $('#sessCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard', '#planCard', '#progCard']) $(id).style.display = 'none';
}
async function enterSession(){
  clearTimeout(RPPOLL);
  let h = {}, w = {}, amenaza = null;
  setStatus('Preparando tu sesión…', true);
  try { [h, w] = await Promise.all([api('/api/history'), api('/api/weak').catch(() => ({}))]); } catch(e){}
  // la amenaza principal de tu equipo, si ya tienes su ficha (no se calcula aquí: tarda)
  try {
    const f = await api('/api/ficha/start', {team: $('#team').value, solo_cache: true});
    const top = f.ready && (f.ficha.amenazas || [])[0];
    if (top) { const r = await api('/api/rivales_con?especie=' + encodeURIComponent(top.base || top.foe)); if (r.equipos.length) amenaza = r; }
  } catch(e){}
  startSession(h, w, amenaza);
}
function startSession(h, w, amenaza){
  const pend = ((h || {}).repaso || {}).pendientes || 0;
  const peor = (w || {}).peor;
  const n0 = {repaso: Math.min(4, pend), focus: peor ? 2 : 0, amenaza: amenaza ? 2 : 0};
  // lo que no se puede (sin errores, sin datos o sin ficha) pasa a posiciones críticas
  const libres = SESS_PLAN.reduce((a, [k, n]) => a + (k in n0 && k !== 'repaso' ? n - n0[k] : 0), 0);
  const blocks = SESS_PLAN.map(([kind, n]) => ({kind, n: kind in n0 ? n0[kind] : kind === 'mixto' ? n + libres : n, done: 0, pts: [], ok: 0}))
    .filter(b => b.n > 0);
  if (peor) { FOCUS = peor.cat; try { localStorage.setItem('vgclab.focus', FOCUS); } catch(e){} }
  SESSION = {active: true, len: 'diaria', blocks, i: 0, t0: Date.now(), awaiting: false, ratingStart: (h.rating || {}), errors: 0, amenaza};
  // lo que vendrá se prepara ya, mientras repasas: las posiciones contra tu amenaza (y las normales)
  const team = $('#team').value;
  if (amenaza && amenaza.equipos.length) {
    amenaza.elegido = amenaza.equipos[Math.floor(Math.random() * amenaza.equipos.length)];
    api('/api/preparar', {team, kinds: ['mixto'], rival: amenaza.elegido}).catch(() => {});
  }
  api('/api/preparar', {team, kinds: ['mixto', 'preview']}).catch(() => {});   // y el team preview entero, en segundo plano
  showSessionCard(false);
  sessionNext();
}
function sessionBlock(){ return SESSION && SESSION.blocks[SESSION.i]; }
function drawSessBar(){
  const bar = $('#sessbar');
  if (!SESSION || !SESSION.active) { bar.className = ''; bar.innerHTML = ''; return; }
  const total = SESSION.blocks.reduce((a, b) => a + b.n, 0), done = SESSION.blocks.reduce((a, b) => a + b.done, 0);
  const b = sessionBlock(), mins = Math.floor((Date.now() - SESSION.t0) / 60000);
  bar.className = 'on';
  bar.innerHTML = `<b>Sesión de hoy</b><span>Bloque ${SESSION.i + 1} de ${SESSION.blocks.length}: ${esc(SESS_NAMES[b.kind])} · ${b.done}/${b.n}</span>
    <div class="sprog"><i style="width:${Math.round(100 * done / total)}%"></i></div><span class="muted">${done}/${total} · ${mins} min</span>
    <button class="btn" id="sessStop">Terminar</button>`;
  $('#sessStop').onclick = () => sessionEnd(true);
}
function sessionNext(){
  if (!SESSION || !SESSION.active) return;
  while (SESSION.i < SESSION.blocks.length && SESSION.blocks[SESSION.i].done >= SESSION.blocks[SESSION.i].n) SESSION.i++;
  if (SESSION.i >= SESSION.blocks.length) return sessionEnd(false);
  const b = sessionBlock();
  SESSION.awaiting = true;
  drawSessBar();
  if (b.kind === 'quiz') { QKIND = 'mix'; }
  if (b.kind === 'preview') api('/api/preparar', {team: $('#team').value, kinds: ['quiz']}).catch(() => {});   // la 1.ª de velocidades, mientras eliges
  THREAT = b.kind === 'amenaza' ? SESSION.amenaza : null;
  $('#kind').value = b.kind === 'amenaza' ? 'mixto' : b.kind;
  newExercise();
  $('#newBtn').textContent = 'Siguiente ▸';
}
function sessionRecord(res){
  if (!SESSION || !SESSION.active || !SESSION.awaiting) return;
  SESSION.awaiting = false;
  const b = sessionBlock(); if (!b) return;
  b.done++;
  if (res.points !== undefined) { b.pts.push(res.points); if (res.tone && res.tone !== 'good') SESSION.errors++; }
  if (res.correct !== undefined) { b.ok += res.correct ? 1 : 0; if (!res.correct) SESSION.errors++; }
  drawSessBar();
  $('#newBtn').textContent = (b.done >= b.n && SESSION.i === SESSION.blocks.length - 1) ? 'Ver el informe ▸' : 'Siguiente ▸';
}
async function sessionEnd(early){
  if (!SESSION) return;
  THREAT = null;
  SESSION.active = false; SESSION.awaiting = false;
  drawSessBar();  let h = {};
  try { h = await api('/api/history'); } catch(e){}
  const r0 = SESSION.ratingStart || {}, r1 = h.rating || {};
  const dr = a => (r0[a] && r1[a]) ? r1[a].r - r0[a].r : 0;
  const mins = Math.round((Date.now() - SESSION.t0) / 60000);
  const rows = SESSION.blocks.filter(b => b.done).map(b => {
    const score = b.kind === 'quiz' ? `${Math.round(100 * b.ok / b.done)} % de acierto` : `${Math.round(b.pts.reduce((a, c) => a + c, 0) / b.pts.length)} puntos de media`;
    return {kind: b.kind, n: b.done, score};
  });
  const sign = x => x > 0 ? `<em class="up">+${x}</em>` : x < 0 ? `<em class="down">${x}</em>` : '=';
  const html = `<div class="pchart"><h4>${early ? 'Sesión terminada antes de tiempo' : '¡Sesión completada!'} · ${mins} min</h4>
    <table class="ptab"><tr><th>Bloque</th><th>Hechos</th><th>Resultado</th></tr>${rows.map(r => `<tr><td>${esc(SESS_NAMES[r.kind])}</td><td>${r.n}</td><td><b>${esc(r.score)}</b></td></tr>`).join('')}</table>
    <p style="margin:10px 0 0">Rating ${r1.general ? r1.general.r : '–'} (${sign(dr('general'))}) · ${SESSION.errors} fallo${SESSION.errors === 1 ? '' : 's'}${SESSION.errors ? ', guardados para repasar' : ''}.</p></div>`;
  SESSION.report = rows.length ? html : '';
  if (rows.length && !early && !SESSION.errors) confetti();
  try { await api('/api/session/save', {minutes: mins, len: SESSION.len, early, blocks: rows, errors: SESSION.errors, dTactico: dr('tactico'), dPreview: dr('preview')}); } catch(e){}
  showHome();
  loadHistory();
}

/* ---------------- mi progreso ---------------- */
function showProgress(on){
  $('#progCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard', '#planCard']) $(id).style.display = 'none';
  else { $('#fieldCard').style.display = ''; $('#controlsCard').style.display = ''; }
}
async function enterProgress(estado){
  clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false);
  showProgress(true);
  PROG_ESTADO = !!estado;
  $('#progCard .card-h').textContent = PROG_ESTADO ? 'Ajustes y estado' : 'Mi progreso';
  $('#progCard').classList.toggle('sin-h', !PROG_ESTADO);       // v57: el título ya está arriba de la página
  setStatus('');
  try {
    const [P, w] = await Promise.all([api('/api/progress'), api('/api/weak').catch(() => null)]);
    drawProgress(P, w);
    for (const b of document.querySelectorAll('#prog [data-go]')) b.onclick = ev => { ev.preventDefault(); goNav(b.dataset.go); };
  }
  catch(e){ $('#prog').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}
const fmtD = s => { const d = new Date(s.replace(' ', 'T')); return isNaN(d) ? s : `${d.getDate()}/${d.getMonth() + 1}`; };
/* gráfico de línea (una serie) con cruz y tooltip al pasar el ratón */
function lineChart(pts, opts){
  const W = opts.W || 640, H = opts.H || 200, P = {l: 44, r: 16, t: 14, b: 26};
  if (pts.length < 2) return `<div class="empty" style="padding:22px">${esc(opts.empty || 'Aún no hay datos suficientes.')}</div>`;
  const ys = pts.map(p => p.y), lo = Math.floor((Math.min(...ys) - 20) / 50) * 50, hi = Math.ceil((Math.max(...ys) + 20) / 50) * 50;
  const X = i => P.l + (W - P.l - P.r) * (pts.length === 1 ? 0.5 : i / (pts.length - 1)), Y = v => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo || 1));
  const step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
  let g = '';
  for (let v = lo; v <= hi; v += step) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${P.l - 8}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  const ticks = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  for (const i of [...new Set(ticks)]) g += `<text x="${X(i)}" y="${H - 6}" class="ax" text-anchor="middle">${esc(pts[i].xl)}</text>`;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${d}L${X(pts.length - 1).toFixed(1)},${H - P.b}L${X(0).toFixed(1)},${H - P.b}Z`;
  const last = pts[pts.length - 1];
  const id = 'c' + Math.random().toString(36).slice(2, 8);
  setTimeout(() => wireChart(id, pts.map((p, i) => ({x: X(i), y: Y(p.y), tip: p.tip})), W, H), 0);
  return `<div class="chart" id="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label)}">${g}
    <path d="${area}" class="ar"/><path d="${d}" class="ln"/>
    <circle cx="${X(pts.length - 1)}" cy="${Y(last.y)}" r="4.5" class="dot"/>
    <text x="${X(pts.length - 1) - 8}" y="${Y(last.y) - 10}" class="lbl" text-anchor="end">${Math.round(last.y)}</text>
    <line class="xh" y1="${P.t}" y2="${H - P.b}" x1="-10" x2="-10"/><circle class="hd" r="5" cx="-10" cy="-10"/></svg><div class="ctip"></div></div>`;
}
function wireChart(id, pts, W, H = 200){
  const el = document.getElementById(id); if (!el) return;
  const svg = el.querySelector('svg'), xh = svg.querySelector('.xh'), hd = svg.querySelector('.hd'), tip = el.querySelector('.ctip');
  svg.addEventListener('mousemove', e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
    let k = 0; for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - x) < Math.abs(pts[k].x - x)) k = i;
    const p = pts[k];
    xh.setAttribute('x1', p.x); xh.setAttribute('x2', p.x); hd.setAttribute('cx', p.x); hd.setAttribute('cy', p.y);
    tip.innerHTML = p.tip; tip.style.display = 'block';
    const px = p.x * r.width / W; tip.style.left = Math.min(Math.max(8, px - 90), r.width - 190) + 'px'; tip.style.top = Math.max(4, p.y * r.height / H - 70) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; xh.setAttribute('x1', -10); xh.setAttribute('x2', -10); hd.setAttribute('cx', -10); });
}
function drawProgress(P, W){
  const S = P.summary || {}, wk = P.weeks || [], cur = wk[wk.length - 1] || {};
  const sign = x => x > 0 ? `<em class="up">+${x}</em>` : x < 0 ? `<em class="down">${x}</em>` : '<span class="muted">=</span>';
  const AD = P.alDia || {};
  let h = (AD.regulacion && (!AD.juez || !AD.calibrada)) ? `<div class="rv saved">${ic('alerta')} El juez aún no está ${AD.juez ? 'medido' : 'aprendido'} con partidas de ${esc(AD.regulacion)}: ejecuta <b>Ajustes → Mantenimiento → 1</b> con internet (1–1,5 h).</div>` : '';
  const rp = (P.ratings || {});
  const mk = list => list.map(x => ({y: x.r, xl: fmtD(x.t), tip: `<b>${Math.round(x.r)}</b> · ${esc(x.t)}`}));
  h += `<div class="pchart"><h4>Tu rating · <b>${S.general ? S.general.r : 1500}</b> <small>${sign(S.general ? S.general.week : 0)} esta semana</small></h4>${lineChart(mk(rp.general || []), {label: 'Rating por decisión', empty: 'Haz algunas posiciones o team previews y verás tu curva.'})}</div>`;
  const userPart = h; h = '';          // a partir de aquí, el estado técnico de la app (plegado al final)
  const J = P.juez, JN = {vivos: 'Pokémon vivos', ps: 'vida restante', estados: 'estados alterados', 'ataque+': 'subidas de ataque', 'velocidad+': 'subidas de velocidad',
    'defensa+': 'subidas de defensa', viento_afin: 'Viento Afín', espacio_raro: 'Espacio Raro a favor', pantallas: 'pantallas', mega_por_usar: 'Mega por usar',
    en_campo: 'Pokémon en el campo', mas_rapido: 'ser más rápido en el campo', amenaza_ko: 'amenazar KO primero',
    quemado_fisico: 'atacante físico quemado', paralizado: 'paralizado', dormido: 'dormido/congelado', envenenado: 'envenenado',
    pantallas_util: 'pantallas útiles', banda_intacta: 'Banda Focus intacta', baya: 'baya sin usar', intimidate_banco: 'Intimidate en el banquillo',
    fakeout_banco: 'Fake Out en el banquillo', redireccion: 'redirección', clima_campo: 'clima/campo a favor', amenaza_banco: 'amenaza KO desde el banquillo',
    ps_mejor: 'vida del más sano', presion: 'presión en el campo', presion_banco: 'presión desde el banquillo'};
  if (J) {
    const m = J.metricas || {}, nw = m.nuevo || {}, old = m.anterior_calibrado || {};
    h += `<div class="pchart"><h4>Juez aprendido de repeticiones <small class="muted">(partidas de Reg ${esc(String(J.regulacion || '').toUpperCase().replace(/^(.)(.)$/, '$1-$2'))})</small></h4><p style="margin:0 0 8px">${J.activo ? '✔ <b>Activo</b>' : '✖ <b>No activo</b> (no mejoraba lo bastante o faltan datos): se usa el juez de siempre'} · aprendido el ${esc(J.fecha || '')} con ${m.posiciones || 0} posiciones de ${m.partidas || 0} partidas.
      Predice quién gana con un acierto del <b>${Math.round(100 * (nw.acierto || 0))} %</b> (el de siempre, ${Math.round(100 * (old.acierto || 0))} %) en partidas que no usó para aprender.</p>
      ${J.fases ? `<table class="ptab"><tr><th>Fase</th><th>Juez de siempre</th><th>Lo que corrige el aprendizaje</th></tr>${['inicio', 'medio', 'final'].map(k => { const f = J.fases[k] || {}; return `<tr><td>${k}</td><td><b>×${(f.a || 0).toFixed(2)}</b></td><td><small>${(f.pesos || []).slice(0, 5).map(x => `${esc(JN[x.n] || x.n)} ${x.w >= 0 ? '+' : ''}${x.w.toFixed(2)}`).join(' · ') || 'nada (los datos no lo justifican)'}</small></td></tr>`; }).join('')}</table>`
        : `<table class="ptab"><tr><th>Lo que más pesa para ganar</th><th>Peso</th></tr>${(J.pesos || []).slice(0, 8).map(x => `<tr><td>${esc(JN[x.n] || x.n)}</td><td><b>${x.w >= 0 ? '+' : ''}${x.w.toFixed(2)}</b></td></tr>`).join('')}</table>`}</div>`;
  }
  const CB = P.calibracion;
  h += `<div class="pchart"><h4>Fiabilidad del análisis</h4>` + (CB ? `<p style="margin:0 0 8px">Última calibración (${esc(CB.fecha)}): en <b>${CB.decisiones}</b> decisiones de ${CB.replays} repeticiones de jugadores fuertes, la app da por buenas el <b>${CB.acuerdo} %</b> (y aceptables otro ${CB.aceptables} %).</p>` +
      `<table class="ptab"><tr><th>Decisión</th><th>Casos</th><th>Acuerdo con ellos</th></tr>${(CB.categorias || []).map(c => `<tr><td>${esc(c.label)}</td><td>${c.n}</td><td><b>${c.acuerdo} %</b></td></tr>`).join('')}</table>` +
      '<p class="note">Donde el acuerdo es bajo, fíate menos del veredicto de la app en ese tipo de decisión.</p>' + calibBankHTML(CB)
    : '<p class="muted" style="margin:0">Aún no has calibrado la app. Ejecuta <b>Ajustes → Mantenimiento</b> (tarea 1 o 5) con internet: analiza repeticiones públicas de jugadores con rating alto y te dice en qué tipo de decisión la app coincide más o menos con ellos.</p>') + '</div>';
  const XP = P.experiencia;
  if (XP && XP.metricas) {
    const m = XP.metricas, fmt = r => r ? ['hoja', 'ladder', 'eval'].map(k => `${r.acuerdo[k] ?? '–'} %`).join(' · ') : '–';
    h += `<div class="pchart"><h4>Experiencia (${esc(XP.fecha || '')})</h4><p style="margin:0 0 6px">Aprendida de <b>${m.decisiones}</b> decisiones de jugadores fuertes: acierta la jugada exacta de cada Pokémon el <b>${Math.round(100 * m.prueba.acierto)} %</b> de las veces en partidas que no vio (el criterio heurístico de antes: ${Math.round(100 * m.heuristico.acierto)} %).
      ${XP.activo ? `<b>Activa</b> en el análisis (β ${XP.beta}${XP.rescate ? `, rescate ${XP.rescate.perdida}/${Math.round(100 * XP.rescate.p)} %` : ''}).` : 'No activa en el veredicto (no mejoraba en todos los bancos): se muestra sólo como información.'}</p>
      ${XP.base ? `<p class="note">Acuerdo (con hojas · ladder · evaluación): sin experiencia ${fmt(XP.base)}${XP.elegido ? ` → con ella ${fmt(XP.elegido)}` : ''}. El ganador lo predice en el ${XP.base.resultado} % de ${XP.base.partidas} partidas${XP.elegido ? ` (con ella, ${XP.elegido.resultado} %)` : ''}.</p>` : ''}</div>`;
  }
  const EX = P.experimentos;
  if (EX && (EX.variantes || []).length) {
    const cell = r => r ? `${r.acuerdo} % <small class="muted">(${r.neto >= 0 ? '+' : ''}${r.neto})</small>` : '<span class="muted">–</span>';
    h += `<div class="pchart"><h4>Último experimento automático (${esc(EX.fecha || '')})</h4><p style="margin:0 0 8px">Versión de partida: <b>${EX.base_hoja} %</b> de acuerdo (banco con hojas).
      ${EX.elegido ? `Se quedó: <b>${esc(EX.elegido.join(', '))}</b>.` : 'Ninguna variante mejoró en los dos bancos: todo sigue igual.'} Entre paréntesis, decisiones netas ganadas frente a la versión actual.</p>
      <table class="ptab"><tr><th>Variante</th><th>Con hojas</th><th>Ladder</th></tr>${EX.variantes.map(v => `<tr><td>${esc(v.desc || v.nombre)}</td><td>${cell(v.hoja)}</td><td>${cell(v.ladder)}</td></tr>`).join('')}</table></div>`;
  }
  const RV = P.revision;
  if (RV && RV.total) {
    h += `<div class="pchart"><h4>Tu revisión de la app</h4><p style="margin:0 0 8px">Has juzgado <b>${RV.total}</b> desacuerdos con jugadores fuertes: tenía razón la app en <b>${RV.counts.app}</b>, el jugador en <b>${RV.counts.jugador}</b>, valían las dos en <b>${RV.counts.ambas}</b> y no lo sabías en ${RV.counts.nose}.` +
      (RV.app_ok != null ? ` Cuando la app dice «error», acierta el <b>${RV.app_ok} %</b> de las veces.` : '') +
      (RV.estimate != null ? ` Precisión real estimada de la app: <b>${RV.estimate} %</b> de las jugadas bien juzgadas.` : '') + '</p>' +
      ((RV.cats || []).length ? `<table class="ptab"><tr><th>Decisión</th><th>Revisadas</th><th>La app tenía razón</th></tr>${RV.cats.map(c => `<tr><td>${esc(c.label)}</td><td>${c.n}</td><td><b>${c.app} %</b></td></tr>`).join('')}</table>` : '') + '</div>';
    const PR = RV.prueba;
    if (PR && PR.grupos) {
      const fila = (nombre, g) => {
        const c = PR.grupos[g] || {};
        return `<tr><td>${nombre}</td>` + (!((c.n_jugador || 0) + (c.n_app || 0)) ? '<td colspan="2"><span class="muted">sin revisar todavía</span></td>'
          : `<td>${c.n_jugador ? `<b>${c.falsos} de ${c.n_jugador}</b>` : '–'}</td><td>${c.n_app ? `${c.aciertos} de ${c.n_app}` : '–'}</td>`) + '</tr>';
      };
      const CL = P.calibracion_limpio, LP = RV.limpio || {};
      h += `<div class="pchart"><h4>Errores falsos de la app</h4>
        <table class="ptab"><tr><th>Casos que has revisado</th><th>Errores falsos</th><th>Aciertos de la app</th></tr>` +
        fila('<b>Examen</b> (partidas nuevas)', 'examen') + fila('Ajuste (partidas nuevas)', 'ajuste') +
        fila('Revisión de octubre <small class="muted">(orientativa)</small>', 'octubre') + '</table>' +
        (CL ? `<p style="margin:8px 0 0">Banco limpio (${esc(CL.fecha || '')}): la app da por buenas el <b>${CL.acuerdo} %</b> de las jugadas de 1500+ · ${CL.decisiones} decisiones.</p>`
            : '<p style="margin:8px 0 0">Aún no has medido el banco limpio: <code>mantenimiento.bat</code>, opción 9.</p>') +
        (LP.pendientes ? `<p style="margin:4px 0 0">Te quedan <b>${LP.pendientes}</b> desacuerdos por revisar en «Revisar la app».</p>` : '') +
        ((PR.historial || []).length > 1 ? `<table class="ptab"><tr><th>Prueba del</th><th>Examen</th><th>Ajuste y octubre</th><th>Aciertos de la app</th></tr>${PR.historial.slice().reverse().map(x => `<tr><td>${esc(x.fecha)}</td><td>${x.grupos && (x.grupos.examen.n_jugador + x.grupos.examen.n_app) ? x.grupos.examen.falsos + ' / ' + x.grupos.examen.n_jugador : '–'}</td><td>${x.falsos} / ${x.n_jugador}</td><td>${x.aciertos} / ${x.n_app}</td></tr>`).join('')}</table>` : '') +
        '<p class="note">La cifra que vale es la del examen: son partidas que nunca se han usado para ajustar la app. Un «error falso» es una jugada en la que diste la razón al jugador (o a los dos) y la app dice «error»; un acierto, una en la que se la diste a ella. Lo que revisas cuenta al momento' + ((PR.historial || []).length > 1 ? '; la segunda tabla es cada prueba completa (rutina mensual y experimentos)' : '') + '.</p></div>';
    } else if (PR) h += `<div class="pchart"><h4>Prueba con tu revisión (${esc(PR.fecha || '')})</h4><p style="margin:0 0 8px">Con el criterio actual, de las <b>${PR.n_jugador}</b> decisiones en las que diste la razón al jugador (o a los dos), la app aún marca <b>${PR.falsos}</b> como error (errores falsos). De las <b>${PR.n_app}</b> en las que le diste la razón a ella, mantiene <b>${PR.aciertos}</b>.</p>` +
      ((PR.historial || []).length > 1 ? `<table class="ptab"><tr><th>Fecha</th><th>Errores falsos</th><th>Aciertos de la app</th></tr>${PR.historial.slice().reverse().map(x => `<tr><td>${esc(x.fecha)}</td><td>${x.falsos} / ${x.n_jugador}</td><td>${x.aciertos} / ${x.n_app}</td></tr>`).join('')}</table>` : '') +
      '<p class="note">Un cambio del criterio es bueno si baja los errores falsos sin perder aciertos de la app. Se repite en la rutina mensual y en los experimentos.</p></div>';
  }
  const tech = h; h = userPart;
  if (PROG_ESTADO) return drawEstado(P, tech);
  drawProgTabs(P, W, h);
}
/* v57: Mi progreso por pestañas (cabe entero sin bajar) */
let PROG_TAB = (() => { try { return localStorage.getItem('roobot.progTab') || 'debiles'; } catch(e){ return 'debiles'; } })();
let PROG_DATA = null;
function drawProgTabs(P, W, ratingHTML){
  PROG_DATA = P;
  const S = P.summary || {}, parts = (P.partidas || []).slice().reverse();
  const tabs = [
    ['debiles', 'diana', 'Puntos débiles', W && W.peor ? `${W.peor.label} · ${W.peor.pct} %` : 'Dónde fallas más'],
    ['rating', 'sube', 'Rating', `${S.general ? S.general.r : 1500}${S.general && S.general.week ? ` · ${S.general.week > 0 ? '+' : ''}${S.general.week} esta semana` : ''}`],
    ['partidas', 'video', 'Partidas analizadas', parts.length ? `${parts.length} partida${parts.length === 1 ? '' : 's'}` : 'Aún ninguna']];
  if (!tabs.some(t => t[0] === PROG_TAB)) PROG_TAB = 'debiles';
  let h = `<div class="pr-top"><div class="qk-tabs pr-tabs">${tabs.map(([k, i, t, d]) => `<button data-ptab="${k}" class="${PROG_TAB === k ? 'on' : ''}"><span class="qk-i">${ic(i)}</span><span><b>${t}</b><small>${esc(d)}</small></span></button>`).join('')}</div>
    <a href="#" class="estado-lnk" data-go="estado">${ic('ajustes')} Estado de la app</a></div>`;
  h += `<section class="pr-p" data-p="debiles">${W ? weakVisual(W) : '<p class="muted">Aún no hay datos: entrena unas cuantas posiciones.</p>'}</section>`;
  h += `<section class="pr-p" data-p="rating"><div class="pr-chart"></div></section>`;
  h += `<section class="pr-p" data-p="partidas">` + (parts.length ? `<table class="ptab pr-tab"><tr><th>Fecha</th><th>Rival</th><th>Resultado</th><th>Precisión</th></tr>` +
      parts.slice(0, 40).map(r => `<tr><td>${esc(r.fecha)}</td><td>${esc(r.rival)}</td><td>${esc(r.resultado || '–')}</td><td><b>${esc(r.precision)}</b></td></tr>`).join('') + '</table>'
      + `<p class="pr-mas"><a href="#" data-go="replay">Ver el informe de cada una en «Tus partidas» ▸</a></p>`
    : `<p class="muted">Aún no has analizado ninguna partida. <a href="#" data-go="replay">Ir a «Tus partidas» ▸</a></p>`) + '</section>';
  const box = $('#prog'); box.innerHTML = h; box.dataset.tab = PROG_TAB;
  const ajusta = () => requestAnimationFrame(() => {
    if (PROG_TAB === 'rating') dibujaRating(P);
    else encajar(box.querySelector(`.pr-p[data-p="${PROG_TAB}"]`), 120);
  });
  for (const t of box.querySelectorAll('[data-ptab]')) t.onclick = () => {
    PROG_TAB = t.dataset.ptab; box.dataset.tab = PROG_TAB;
    try { localStorage.setItem('roobot.progTab', PROG_TAB); } catch(e){}
    for (const x of box.querySelectorAll('[data-ptab]')) x.classList.toggle('on', x === t);
    ajusta();
  };
  ajusta();
}
/* el gráfico del rating ocupa justo el hueco que queda hasta abajo */
function dibujaRating(P){
  const sec = $('#prog .pr-p[data-p="rating"]'); if (!sec) return;
  const S = P.summary || {}, rp = P.ratings || {}, z = typeof ZOOM === 'function' ? ZOOM() : 1;
  const sign = x => x > 0 ? `<em class="up">+${x}</em>` : x < 0 ? `<em class="down">${x}</em>` : '<span class="muted">=</span>';
  sec.innerHTML = `<div class="pchart pr-chart"><h4>Tu rating · <b>${S.general ? S.general.r : 1500}</b> <small>${sign(S.general ? S.general.week : 0)} esta semana</small></h4><div class="pr-cv"></div></div>`;
  const cv = sec.querySelector('.pr-cv');
  const alto = Math.max(160, Math.min(520, innerHeight / z - cv.getBoundingClientRect().top - 44)), ancho = Math.max(320, cv.clientWidth);
  const mk = list => list.map(x => ({y: x.r, xl: fmtD(x.t), tip: `<b>${Math.round(x.r)}</b> · ${esc(x.t)}`}));
  const pinta = H => { cv.innerHTML = lineChart(mk(rp.general || []), {label: 'Rating por decisión', W: ancho, H, empty: 'Haz algunas posiciones o team previews y verás tu curva.'}); };
  pinta(alto);
  const sobra = sobraPagina();
  if (sobra > 1 && alto > 160) pinta(Math.max(140, alto - sobra - 4));
}
addEventListener('resize', () => { if (PROG_DATA && PROG_TAB === 'rating' && $('#progCard').style.display === 'block' && !PROG_ESTADO) dibujaRating(PROG_DATA); });

/* «Estado de la app»: ajustes (usuario de Showdown, reloj) y el estado del juez, la calibración y los experimentos */
let PROG_ESTADO = false;
function drawEstado(P, tech){
  let h = `<div class="pchart"><h4>Ajustes</h4><div class="pl-form">
      <label>Tu usuario de Showdown (varios, separados por comas)<input id="ajUser" value="${esc((AJ.showdown || []).join(', '))}"></label>
    </div><div class="muted" id="ajState" style="font-size:12px"></div></div>`;
  const CBs = P.calibracion;
  h += `<details class="sec appstate" open style="margin-top:18px"><summary>Lo que mide la app<small>${CBs && CBs.acuerdo != null ? `acuerdo con 1500+: ${CBs.acuerdo} %` : 'calibración, juez y experimentos'}</small></summary><div class="body"><div class="row" style="margin:0 0 12px"><button class="btn" data-go="revision">⚖ Revisar desacuerdos de la app</button></div>${tech}</div></details>`;
  $('#prog').innerHTML = h;
  const guardar = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {showdown: $('#ajUser').value})); $('#ajState').textContent = 'Guardado ✓'; }
    catch(e){ $('#ajState').textContent = 'Error: ' + e.message; }
  };
  $('#ajUser').onchange = guardar;
}
// evolución con el banco de prueba fijo: las únicas calibraciones comparables entre sí
function calibBankHTML(CB){
  const bt = h => h.banco === true ? 'ladder' : h.banco;
  const cur = bt(CB) || 'hoja';
  const all = (CB.historial || []).concat([CB]).filter(h => h && bt(h) === cur);
  if (!all.length) return '<p class="note">Consejo: calibra con el banco fijo (<b>Ajustes → Mantenimiento</b>, tarea 5) para poder comparar jueces de verdad.</p>';
  return `<h4 style="margin-top:14px">Con el banco de prueba fijo ${cur === 'hoja' ? 'con hojas abiertas (como en torneo)' : 'de ladder (sin hojas)'} · comparables</h4><table class="ptab"><tr><th>Fecha</th><th>Juez</th><th>Acuerdo</th><th>+ aceptables</th></tr>` +
    all.map(h => `<tr><td>${esc(h.fecha || '')}</td><td>${esc(h.juez || '')}</td><td><b>${h.acuerdo} %</b></td><td>${h.aceptables != null ? (Math.round(10 * (h.acuerdo + h.aceptables)) / 10) + ' %' : '–'}</td></tr>`).join('') + '</table>';
}
