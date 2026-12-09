/* RooBot · la portada y los puntos débiles. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- páginas sin campo (portada y entrenamiento libre) ---------------- */
function enterPage(nav){
  relojStop();
  clearTimeout(POLL); clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false); showProgress(false);
  showSessionCard(false);
  for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#progCard']) $(id).style.display = 'none';
  document.body.classList.add('home');
  const box = $('#homeCard'); box.style.display = '';
  markNav(nav);
  setStatus('');
  return box;
}
/* lo que la portada y el entrenamiento libre piden al servidor (la ficha sólo si ya está calculada: no se calcula aquí) */
async function datosPortada(){
  let h = {}, w = {}, ficha = null;
  const team = $('#team').value;
  try {
    [h, w, ficha] = await Promise.all([api('/api/history'), api('/api/weak').catch(() => ({})),
      api('/api/ficha/start', {team, solo_cache: true}).then(f => f.ready ? f.ficha : null).catch(() => null)]);
  } catch(e){}
  return {h, w, ficha, equipo: (($('#team').selectedOptions[0] || {}).textContent || '').replace(/^★\s*/, '')};
}
const RATING_FIRME = 30;          // decisiones a partir de las que el rating deja de ser provisional
const rangoTxt = c => c && c.rango ? ` (entre ${c.rango[0]} y ${c.rango[1]} %)` : '';
/* los modos del entrenamiento libre: la portada los enseña en pequeño y la página «Entrenamiento libre» en grande */
const LIBRE = [
  {k: 'posiciones', t: 'Posiciones', d: 'Decisiones críticas de cualquier fase: elige la jugada de tus dos Pokémon.',
   i: '<path d="M4 4l10 10M4 4h4M4 4v4M20 4L10 14M20 4h-4M20 4v4M8 16l-4 4M16 16l4 4M7 13l4 4M17 13l-4 4"/>'},
  {k: 'preview', t: 'Team preview', d: 'Elige tus 4 y tus leads contra un equipo del metajuego. Con Bo3.',
   i: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'},
  {k: 'repaso', t: 'Repasar errores', d: 'Las posiciones que fallaste, otra vez, sin decirte qué elegiste.',
   i: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>'},
  {k: 'focus', t: 'Punto débil', d: 'Posiciones en las que decide el tipo de jugada que más fallas.',
   i: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>'},
  {k: 'amenaza', t: 'Contra amenazas', d: 'Posiciones contra equipos con lo que más castiga a tu equipo.',
   i: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M12 8v5M12 16v.5"/>'},
  {k: 'quiz', t: 'Velocidades y daños', d: '¿Quién se mueve antes? ¿Lo deja KO? Preguntas rápidas con tu equipo.',
   i: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>'},
];
const libreIcon = m => `<svg viewBox="0 0 24 24" aria-hidden="true">${m.i}</svg>`;
function libreStat(k, {h, w, ficha}){
  const r = h.rating || {}, rp = h.repaso || {}, q = h.quiz || {};
  const prov = x => x && x.n < RATING_FIRME ? ' · provisional' : '';
  switch (k) {
    case 'posiciones': return r.tactico && r.tactico.n ? `Rating ${r.tactico.r} · ${r.tactico.n} decisiones${prov(r.tactico)}` : 'Aún sin rating: empieza aquí';
    case 'preview': return r.preview && r.preview.n ? `Rating ${r.preview.r} · ${r.preview.n} team previews${prov(r.preview)}` : 'Aún sin rating';
    case 'repaso': return rp.total ? `<b>${rp.pendientes || 0}</b> para hoy · ${rp.total} guardados` : 'Sin errores guardados';
    case 'focus': return w.peor ? `<b>${esc(w.peor.label)}</b>: ${w.peor.pct} %${rangoTxt(w.peor)}` : `Aún pocos datos (hacen falta ${w.minimo || 10} decisiones de un tipo)`;
    case 'amenaza': {
      const am = ficha && (ficha.amenazas || []).slice(0, 3).map(a => a.foe);
      return am && am.length ? esc(am.join(', ')) : 'Necesita la ficha de tu equipo (en «Mi equipo»)';
    }
    case 'quiz': return q.n ? `Aciertas el ${q.acierto} %${q.pendientes ? ` · ${q.pendientes} por repasar` : ''}` : 'Aún sin preguntas';
  }
  return '';
}
function sesionTxt({h, w, ficha}){
  const pend = (h.repaso || {}).pendientes || 0, partes = [];
  if (pend) partes.push(`tus ${Math.min(pend, 4)} errores pendientes`);
  if (w.peor) partes.push('tu punto débil');
  if (ficha && (ficha.amenazas || []).length) partes.push('tus amenazas');
  partes.push('posiciones críticas', 'un team preview', 'velocidades');
  const t = partes.join(', ').replace(/, ([^,]*)$/, ' y $1');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function sparkline(vals, w = 220, hh = 44){
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), k = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(hh - 4 - (v - lo) / k * (hh - 8)).toFixed(1)}`).join(' ');
  const last = pts.split(' ').pop().split(',');
  return `<svg class="spark" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5"/></svg>`;
}
/* ---------------- inicio: la sesión de hoy y cómo vas ---------------- */
async function showHome(){
  const box = enterPage('inicio');
  const D = await datosPortada();
  if (!document.body.classList.contains('home') || !$('.nav[data-kind="inicio"].on')) return;   // ya te has ido
  const {h, w, ficha, equipo} = D;
  const rt = (h.rating || {}).general, pend = (h.repaso || {}).pendientes || 0, worst = w.peor, ra = h.racha || {};
  const hr = new Date().getHours(), saludo = hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
  const fecha = new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'});
  const tip = worst ? `<b>Hoy toca ${esc(worst.label.toLowerCase())}:</b> aciertas el ${worst.pct} %${rangoTxt(worst)} de esas decisiones. ${pend ? `Empezamos por tus ${Math.min(pend, 4)} errores pendientes y luego te pongo posiciones donde eso decide.` : 'Te pongo posiciones donde eso decide.'}`
    : pend ? `<b>Tienes ${pend} errores por repasar.</b> Empezamos por ellos y luego vamos con posiciones críticas.`
    : (rt && rt.n < RATING_FIRME) ? `<b>Estoy conociéndote.</b> Llevas ${rt.n || 0} de ${RATING_FIRME} decisiones: hasta entonces tu rating y tu punto débil son provisionales.`
    : '<b>¡Vamos!</b> Una sesión corta cada día rinde más que una larga de vez en cuando.';
  // tu semana: de lunes a domingo
  // tus últimas 4 semanas, de lunes a domingo (la de abajo es ésta)
  const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const dia = d => `<i class="${d.ok ? 'ok' : ''}${d.hoy ? ' hoy' : ''}${d.futuro ? ' fut' : ''}" title="${esc(new Date(d.d + 'T12:00').toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'}))}${d.ok ? ' · entrenaste' : ''}">${d.ok ? '✓' : ''}</i>`;
  const semana = `<div class="hsem dias">${DIAS.map(x => `<span>${x}</span>`).join('')}</div>` +
    (ra.semanas || []).map(s => `<div class="hsem">${s.map(dia).join('')}</div>`).join('');
  // tu nivel: rating, curva y puntos medios por fase
  const pt = h.porTipo || {}, FASES = [['lead', 'Turno 1'], ['medio', 'Medio juego'], ['final', 'Finales'], ['preview', 'Team preview']];
  const fases = FASES.filter(([k]) => pt[k] != null).map(([k, l]) => {
    const v = pt[k], col = v >= 80 ? 'var(--good)' : v >= 60 ? 'var(--ok)' : 'var(--bad)';
    return `<div class="hf"><span>${l}</span><div class="bar2"><i style="width:${v}%;background:${col}"></i></div><b>${Math.round(v)}</b></div>`;
  }).join('');
  // tu equipo y sus amenazas (si ya hay ficha)
  const amz = ((ficha || {}).amenazas || []).slice(0, 3);
  const amenazas = amz.length ? amz.map(a => `<li><span class="hmon" data-mon="${esc(a.foe)}"></span><div><b>${esc(a.foe)}</b><small>${esc(a.move)} a ${esc(a.target)}: ${a.dmg} %${a.answer ? ` · respuesta: ${esc(a.answer.mon)}` : ''}</small></div></li>`).join('')
    : '<li class="vacio">Calcula la ficha en «Mi equipo» para ver qué le hace más daño.</li>';
  const errores = (h.errores || []).map(e => `<li><small>${esc(e.fecha)} · ${esc(e.rival || '')}</small><div class="hx"><span class="mal">✗ ${esc(e.eleccion)}</span><span class="bien">✓ ${esc(e.mejor)}</span></div></li>`).join('');
  box.innerHTML = `
    ${SESSION && !SESSION.active && SESSION.report ? `<div class="hlast">${SESSION.report}</div>` : ''}
    <div class="hhead"><div><small>${esc(fecha)}</small><h3>${saludo}</h3></div>${rooHTML(tip, worst || pend ? 'tip' : 'good', 64)}</div>
    <div class="hero ciclo">
      <span class="kicker">Tu entrenamiento · juega, analiza y entrena</span>
      <div class="cic dos">
        <button class="cic-p" id="cicPartidas" data-go="replay"><i>1</i><span>Tus partidas</span><b id="cicPartB">…</b><small id="cicPartS">Buscando en Showdown</small></button>
        <button class="cic-p ses" data-go="sesion"><i>2</i><span>Sesión de hoy · 15 min · con ${esc(equipo || 'tu equipo')}</span>
          <b>${esc(sesionTxt(D))}</b><small>Empezar ▸</small></button>
      </div>
    </div>
    <div class="hgrid">
      <div class="hp">
        <div class="hp-h">Tu semana</div>
        <div class="hcal">${semana}</div>
        <p class="hp-big"><b>${h.semana || 0}</b> ${h.semana === 1 ? 'ejercicio' : 'ejercicios'} en 7 días${h.hoy ? ` · <b>${h.hoy}</b> hoy` : ''}</p>
        <p class="muted">🔥 Racha: <b>${ra.actual || 0}</b> ${ra.actual === 1 ? 'día' : 'días'} · la mejor, ${ra.mejor || 0}</p>
      </div>
      <div class="hp">
        <div class="hp-h">Tu nivel</div>
        <div class="hrt"><b class="cnt">${rt ? rt.r : '–'}</b><span>rating${rt && rt.week ? ` <em class="${rt.week > 0 ? 'up' : 'down'}">${rt.week > 0 ? '+' : ''}${rt.week} esta semana</em>` : ''}</span></div>
        ${rt && rt.n < RATING_FIRME ? `<p class="hprov">Provisional: ${rt.n || 0} de ${RATING_FIRME} decisiones. Hasta entonces se mueve mucho por azar.</p>` : ''}
        ${sparkline(h.ratingHist && h.ratingHist.length ? h.ratingHist : (rt || {}).hist)}
        ${fases ? `<div class="hfases"><small class="muted">Puntos medios por fase (de 100)</small>${fases}</div>` : '<p class="muted">Cuando hagas ejercicios, aquí verás tu curva y cómo te va en cada fase de la partida.</p>'}
      </div>
      <div class="hp">
        <div class="hp-h">Tu equipo <button class="lnk" data-go="plan">Ver ficha ▸</button></div>
        <p class="hp-big"><b>${esc(equipo || 'Sin equipo')}</b></p>
        <div class="hmons" id="homeMons"></div>
        <div class="muted hp-sub">Lo que más le castiga</div>
        <ul class="hamz">${amenazas}</ul>
      </div>
    </div>
    <div class="hgrid dos">
      <div class="hp">
        <div class="hp-h">Entrenamiento libre <button class="lnk" data-go="libre">Ver todo ▸</button></div>
        <div class="hlib">${LIBRE.map(m => `<button data-go="${m.k}">${libreIcon(m)}<span>${m.t}</span><small>${libreStat(m.k, D)}</small></button>`).join('')}</div>
      </div>
      <div class="hp">
        <div class="hp-h">Tus últimos errores ${errores ? '<button class="lnk" data-go="repaso">Repasarlos ▸</button>' : ''}</div>
        ${errores ? `<ul class="herr">${errores}</ul>` : '<p class="muted">Aún no hay errores guardados. Cuando falles un ejercicio, o en tus partidas analizadas, aparecerán aquí para repasarlos.</p>'}
      </div>
    </div>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  countUp(box.querySelector('.hrt .cnt'), +(rt && rt.r));
  pintarMons(box);
  cicloPartidas(pend);
}
/* los sprites pequeños: los de tu equipo y los de las amenazas */
async function pintarMons(box){
  for (const el of box.querySelectorAll('.hmon[data-mon]')) el.appendChild(iconImg(monFromName(el.dataset.mon)));
  const cont = box.querySelector('#homeMons');
  if (!cont) return;
  try {
    const t = await api('/api/team?path=' + encodeURIComponent($('#team').value));
    for (const n of t.pokemon || []) { const s = document.createElement('span'); s.className = 'hmon'; s.title = n; s.appendChild(iconImg(monFromName(n))); cont.appendChild(s); }
  } catch(e){}
}
/* ---------------- entrenamiento libre: todas las opciones por separado ---------------- */
async function showLibre(){
  const box = enterPage('libre');
  const D = await datosPortada();
  if (!$('.nav[data-kind="libre"].on')) return;
  box.innerHTML = `
    <div class="hhead lib"><div><small>Elige qué entrenar, en el orden que quieras</small><h3>Entrenamiento libre</h3></div></div>
    <button class="lib-ses" data-go="sesion"><span class="kicker">Sesión de hoy · 15 min · con ${esc(D.equipo || 'tu equipo')}</span>
      <b>${esc(sesionTxt(D))}</b><small>La app elige por ti y en el orden que más rinde. <em>Empezar ▸</em></small></button>
    <div class="lib-grid">${LIBRE.map(m => `<button class="lib-t" data-go="${m.k}">${libreIcon(m)}<b>${m.t}</b><p>${m.d}</p><small>${libreStat(m.k, D)}</small></button>`).join('')}</div>
    <p class="muted lib-nota">Todo cuenta para tu rating salvo los repasos y las velocidades. Tus errores pasan solos a «Repasar errores».</p>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
}
/* paso 1 del ciclo: tus partidas nuevas de Showdown (se buscan aparte para no frenar la portada) */
async function cicloPartidas(pend){
  const b = $('#cicPartB'), s = $('#cicPartS'), btn = $('#cicPartidas');
  if (!b) return;
  const marcar = ahora => { btn.classList.toggle('now', ahora); };
  try {
    const aj = await api('/api/ajustes');
    if (!aj.showdown.length) { b.textContent = 'Conecta Showdown'; s.textContent = 'Tu usuario, una vez ▸'; marcar(true); return; }
    const mp = await api('/api/mis_partidas');
    if (!$('#cicPartB')) return;
    if (LOTE) { b.textContent = 'Analizando…'; s.textContent = 'Puedes ir entrenando'; return; }
    if (mp.nuevas) {
      b.textContent = `${mp.nuevas} ${mp.nuevas === 1 ? 'nueva' : 'nuevas'}`; s.textContent = 'Analizarlas ▸'; marcar(true);
      btn.onclick = () => { goNav('replay'); analizarNuevas(); };
    } else { b.textContent = '✓ Al día'; s.textContent = mp.partidas.length ? 'Juega y súbelas' : 'Juega y sube tus partidas'; btn.classList.add('ok'); }
  } catch(e){ b.textContent = 'Sin conexión'; s.textContent = 'Pega una repetición ▸'; }
  // el paso que toca: el primero sin hacer
  if (!document.querySelector('.cic-p.now')) {
    const p = [...document.querySelectorAll('.cic-p')].find(x => !x.classList.contains('ok'));
    if (p) p.classList.add('now');
  }
}
/* ---------------- puntos débiles y ejercicios dirigidos ---------------- */
let FOCUS = null;
try { FOCUS = localStorage.getItem('vgclab.focus') || null; } catch(e){}
function weakHTML(w){
  let h = '';
    if (w.peor) h += `<div class="wk-rec">🎯 Donde más fallas: <b>${esc(w.peor.label)}</b> (aciertas el ${w.peor.pct} %${w.peor.rango ? `, de verdad entre el ${w.peor.rango[0]} y el ${w.peor.rango[1]} %` : ''}). La sesión de hoy lo entrena.</div>`;
    else h += `<div class="wk-rec">Aún hay pocos datos: con ${w.minimo || 10} decisiones de un tipo te diré si es tu punto débil.</div>`;
    const cats = w.categorias.slice().sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    cats.forEach((c, i) => {
      if (i === 5) h += `<details class="wk-more"><summary>Ver las ${cats.length}</summary>`;
      const col = c.pct === null ? 'var(--dim)' : c.pct >= 80 ? 'var(--good)' : c.pct >= 60 ? 'var(--ok)' : 'var(--bad)';
      const trend = c.reciente !== null && c.pct !== null && c.n >= 15 ? (c.reciente > c.pct + 4 ? ' ↗' : c.reciente < c.pct - 4 ? ' ↘' : '') : '';
      h += `<div class="wk-row"><div><b>${esc(c.label)}</b></div>
        <div class="bar2"><i style="width:${c.pct ?? 0}%;background:${col}"></i></div>
        <div style="font-weight:700;color:${col}" title="${c.n} situaciones · ${c.errores} fallos${c.rango ? ` · de verdad entre ${c.rango[0]} y ${c.rango[1]} %` : ''}">${c.pct === null ? '–' : c.pct + ' %'}${trend}</div></div>`;
    });
    if (cats.length > 5) h += '</details>';
  return h;
}

/* ---------------- Ajustes: cómo se ven los sprites, el reloj y tu usuario de Showdown ---------------- */
async function showAjustes(){
  const box = enterPage('ajustes');
  let poke = null;
  try { poke = ((await api('/api/team?path=' + encodeURIComponent($('#team').value))).pokemon || [])[0]; } catch(e){}
  if (!$('.nav[data-kind="ajustes"].on')) return;
  const m = monFromName(poke || 'Pikachu');
  const op = (v, t, d) => `<button class="aj-op${AJ.sprites === v ? ' on' : ''}" data-sprites="${v}"><span class="aj-prev" data-v="${v}"></span><b>${t}</b><small>${d}</small></button>`;
  box.innerHTML = `
    <div class="hhead lib"><div><small>Se guardan en tu PC (logs\\ajustes.json)</small><h3>Ajustes</h3></div></div>
    <div class="hp aj">
      <div class="hp-h">Sprites de los Pokémon</div>
      <div class="aj-ops">${op('animados', 'Animados 3D', 'Los de Showdown: se mueven, pero se ven pixelados al ampliarlos.')}${op('home', 'Estáticos de HOME', 'Los de Pokémon HOME: nítidos, sin animación. Tus Pokémon, de frente y en espejo.')}</div>
    </div>
    <div class="hp aj">
      <div class="hp-h">Partida</div>
      <label class="aj-f">Reloj de torneo (45 s por turno, 90 s el team preview)
        <select id="ajReloj2"><option value="1"${AJ.reloj ? ' selected' : ''}>Encendido</option><option value="0"${AJ.reloj ? '' : ' selected'}>Apagado</option></select></label>
      <label class="aj-f">Tu usuario de Showdown (varios, separados por comas)
        <input id="ajUser2" value="${esc((AJ.showdown || []).join(', '))}"></label>
      <div class="row"><button class="btn primary" id="ajSave2">Guardar</button><span id="ajState2" class="muted"></span></div>
    </div>
    <p class="estado-lnk"><a href="#" id="ajEstado">⚙ Estado de la app (juez, calibración y revisión) ▸</a></p>`;
  // la vista previa de cada estilo, con el primer Pokémon de tu equipo
  for (const el of box.querySelectorAll('.aj-prev')) {
    const antes = AJ.sprites; AJ.sprites = el.dataset.v; el.appendChild(spriteImg(m, false)); AJ.sprites = antes;
  }
  for (const b of box.querySelectorAll('[data-sprites]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {sprites: b.dataset.sprites})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-sprites]')) x.classList.toggle('on', x === b);
    $('#ajState2').textContent = 'Sprites: ' + (AJ.sprites === 'home' ? 'estáticos de HOME' : 'animados 3D') + ' ✓';
  };
  $('#ajSave2').onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {showdown: $('#ajUser2').value, reloj: $('#ajReloj2').value === '1'})); $('#ajState2').textContent = 'Guardado ✓'; }
    catch(e){ $('#ajState2').textContent = '⚠ ' + e.message; }
  };
  $('#ajEstado').onclick = ev => { ev.preventDefault(); goNav('estado'); };
}
