/* RooBot · la portada y los puntos débiles. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- páginas sin campo (portada y entrenamiento libre) ---------------- */
function enterPage(nav){
  relojStop();
  clearTimeout(POLL); clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false); showProgress(false);
  showSessionCard(false);
  for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#progCard']) $(id).style.display = 'none';
  document.body.classList.add('home');
  const hj = document.getElementById('tpHoja'); if (hj) hj.remove();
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
const ICO = {
  posiciones: '<path d="M4 4l10 10M4 4h4M4 4v4M20 4L10 14M20 4h-4M20 4v4M8 16l-4 4M16 16l4 4M7 13l4 4M17 13l-4 4"/>',
  preview: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  repaso: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>',
  quiz: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  sesion: '<path d="M8 5v14l11-7z"/>',
  replay: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  fuego: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
  diana: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  escudo: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || ''}</svg>`;
/* v53: un Pokémon de HOME en cada botón grande, a la derecha, asomando por arriba y fundido con él por abajo */
const PK = {
  'ini-sesion': ['infernape', '#ff8a3d'], 'ini-partidas': ['incineroar', '#e8473a'], 'lib-sesion': ['rayquaza-mega', '#3fc97a'],
  posiciones: ['rillaboom', '#4fd36a'], preview: ['milotic', '#ff8fb0'], repaso: ['gliscor', '#b07cff'], quiz: ['regieleki', '#ffd93b'],
  info: ['ninetales-alola', '#9fe3ff'], ajustes: ['metagross-mega', '#6fb6ff'],
  // v59: el resto de pantallas
  medallas: ['gholdengo', '#ffcb3d'], consulta: ['alakazam', '#f2b25a'], sync: ['rotom', '#ff9a4d'], fondos: ['togekiss', '#9fd6ff'],
  replay: ['garchomp', '#6f8fff'], plan: ['dragonite', '#ffa95a'], progreso: ['charizard-mega-y', '#ff7a3d'], estado: ['magnezone', '#9fc4ff'],
  sesion: ['rayquaza-mega', '#3fc97a'],
};
/* v59: en las pantallas con el título en la barra de arriba, su Pokémon asoma junto al botón */
const TOP_PK = {replay: 'replay', plan: 'plan', progreso: 'progreso', estado: 'estado', revision: 'estado', sesion: 'sesion',
  preview: 'preview', repaso: 'repaso', quiz: 'quiz'};
function topPk(kind){
  const box = document.getElementById('topPk'); if (!box) return;
  const k = SESSION && SESSION.active ? 'sesion' : TOP_PK[kind] || (MODES[kind] ? 'posiciones' : null);
  const n = k && PK[k] ? PK[k][0] : null;
  if (box.dataset.pk === (n || '')) return;
  box.dataset.pk = n || '';
  box.style.setProperty('--c', n ? PK[k][1] : 'transparent');
  box.innerHTML = n ? `<img src="${SD}home/menu-${n}.png" alt="" draggable="false" onerror="this.remove()">` : '';
}
// v59: la sombra va en el contenedor y el fundido de abajo en la imagen; si los dos van en la imagen, el fundido corta
// la sombra por los bordes de su recuadro y se ve un cuadrado oscuro detrás del Pokémon
const pkImg = k => PK[k] ? `<i class="pk"><img src="${SD}home/menu-${PK[k][0]}.png" alt="" draggable="false" onerror="this.parentNode.remove()"></i>` : '';
const pkVar = k => PK[k] ? ` style="--c:${PK[k][1]}"` : '';
/* el entrenamiento libre (v52): cuatro modos. «Posiciones» mezcla sola tu punto débil y tus amenazas. */
const LIBRE = [
  {k: 'posiciones', t: 'Posiciones', d: 'Decide la jugada · a veces tu punto débil o tus amenazas'},
  {k: 'preview', t: 'Team preview', d: 'Tus 4 y tu lead · con Bo3'},
  {k: 'repaso', t: 'Repasar errores', d: 'Lo que fallaste, otra vez'},
  {k: 'quiz', t: 'Velocidades y daños', d: '¿Quién va antes? ¿Lo deja KO?'},
];
function libreStat(k, {h}){
  const r = h.rating || {}, rp = h.repaso || {}, q = h.quiz || {};
  switch (k) {
    case 'posiciones': return r.tactico && r.tactico.n ? `<b>${r.tactico.r}</b> rating` : 'Empieza aquí';
    case 'preview': return r.preview && r.preview.n ? `<b>${r.preview.r}</b> rating` : 'Sin rating aún';
    case 'repaso': return rp.pendientes ? `<b>${rp.pendientes}</b> para hoy` : rp.total ? `${rp.total} guardados` : 'Nada pendiente';
    case 'quiz': return q.n ? `<b>${q.acierto} %</b> aciertos` : 'Sin preguntas aún';
  }
  return '';
}
function sesionTxt({h, w, ficha}){
  const pend = (h.repaso || {}).pendientes || 0, partes = [];
  if (pend) partes.push(`${Math.min(pend, 4)} errores`);
  if (w.peor) partes.push('tu punto débil');
  if (ficha && (ficha.amenazas || []).length) partes.push('tus amenazas');
  partes.push('posiciones', 'team preview', 'velocidades');
  return partes.join(' · ');
}
function sparkline(vals, w = 220, hh = 44){
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), k = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(hh - 4 - (v - lo) / k * (hh - 8)).toFixed(1)}`).join(' ');
  const last = pts.split(' ').pop().split(',');
  return `<svg class="spark" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5"/></svg>`;
}
/* ---------------- inicio (v52): lo esencial, sin bajar ---------------- */
async function showHome(){
  const box = enterPage('inicio');
  const D = await datosPortada();
  if (!document.body.classList.contains('home') || !$('.nav[data-kind="inicio"].on')) return;   // ya te has ido
  const {h, w, ficha, equipo} = D;
  const rt = (h.rating || {}).general, pend = (h.repaso || {}).pendientes || 0, worst = w.peor, ra = h.racha || {};
  const hr = new Date().getHours(), saludo = hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
  const fecha = (f => f[0].toUpperCase() + f.slice(1))(new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'}));
  const tip = worst ? `Hoy toca <b>${esc(worst.label.toLowerCase())}</b>`
    : pend ? `Tienes <b>${pend} errores</b> por repasar`
    : (rt && rt.n < RATING_FIRME) ? `Te voy conociendo: <b>${rt.n || 0} de ${RATING_FIRME}</b> decisiones`
    : '<b>Una sesión corta</b> al día rinde más';
  // v54: cuatro paneles como en la v44 (semana, nivel, equipo y errores), con el estilo nuevo y sin bajar
  const dia = d => `<i class="${d.ok ? 'ok' : ''}${d.hoy ? ' hoy' : ''}${d.futuro ? ' fut' : ''}" title="${esc(new Date(d.d + 'T12:00').toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'}))}${d.ok ? ' · entrenaste' : ''}">${d.ok ? '✓' : ''}</i>`;
  const semanas = (ra.semanas || []);
  const cal = `<div class="hsem dias">${'LMXJVSD'.split('').map(x => `<span>${x}</span>`).join('')}</div>` +
    semanas.map((sm, i) => `<div class="hsem${i < semanas.length - 2 ? ' vieja' : ''}${i < semanas.length - 3 ? ' muyvieja' : ''}">${sm.map(dia).join('')}</div>`).join('');
  const pt = h.porTipo || {}, FASES = [['lead', 'Turno 1'], ['medio', 'Medio juego'], ['final', 'Finales'], ['preview', 'Preview']];
  const fases = FASES.filter(([k]) => pt[k] != null).map(([k, l]) => {
    const v = Math.round(pt[k]), col = v >= 80 ? 'var(--good)' : v >= 60 ? 'var(--ok)' : 'var(--bad)';
    return `<div class="hf"><span>${l}</span><div class="bar2"><i style="width:${v}%;background:${col}"></i></div><b>${v}</b></div>`;
  }).join('');
  const amz = ((ficha || {}).amenazas || []).slice(0, 4);
  const amenazas = amz.length ? amz.map(a => `<li><span class="hmon" data-mon="${esc(a.foe)}"></span><div><b>${esc(a.foe)}</b><small>${esc(a.move)} → ${esc(a.target)} · ${a.dmg} %</small></div></li>`).join('')
    : '<li class="vacio">Calcula la ficha para ver qué te castiga ▸</li>';
  await especiesListas; await iconosListos;
  const errores = (h.errores || []).slice(0, 4).map(e => `<li><small>${esc(e.fecha)}${e.rival ? ' · ' + esc(e.rival) : ''}</small><span class="mal">✗ ${jugadaHTML(e.eleccion)}</span><span class="bien">✓ ${jugadaHTML(e.mejor)}</span></li>`).join('');
  box.innerHTML = `
    ${SESSION && !SESSION.active && SESSION.report ? `<div class="hlast">${SESSION.report}</div>` : ''}
    <div class="pg inicio">
      <div class="pg-h"><div><small>${esc(fecha)}</small><h3>${saludo}</h3></div>
        ${consejoHTML(w.consejo, tip)}</div>
      <div class="ini-acc">
        <button class="acc-ses con-pk"${pkVar('ini-sesion')} data-go="sesion">${ico('sesion')}<span><small>Sesión de hoy · 15 min</small><b>Entrenar ahora</b><em>${esc(sesionTxt(D))}</em></span>${pkImg('ini-sesion')}</button>
        <button class="acc-part con-pk"${pkVar('ini-partidas')} id="cicPartidas" data-go="replay">${ico('replay')}<span><small>Tus partidas</small><b id="cicPartB">…</b><em id="cicPartS">Buscando en Showdown</em></span>${pkImg('ini-partidas')}</button>
      </div>
      <div class="ini-pan">
        <section class="ipn sem"><h4>${ico('fuego')}Tu semana</h4>
          <div class="hcal">${cal}</div>
          <div class="ipn-racha"><b>${ra.actual || 0}</b><span>${ra.actual === 1 ? 'día seguido' : 'días seguidos'}<small>la mejor, ${ra.mejor || 0}${ra.sesionesMes ? ` · ${ra.sesionesMes} sesiones este mes` : ''}</small></span></div>
          <div class="ipn-pie"><span><b>${h.semana || 0}</b> ${h.semana === 1 ? 'ejercicio' : 'ejercicios'} en 7 días</span>${h.hoy ? `<span><b>${h.hoy}</b> hoy</span>` : ''}</div>
        </section>
        <section class="ipn niv"><h4>${ico('diana')}Tu nivel</h4>
          <div class="hrt"><b class="cnt">${rt ? rt.r : '–'}</b><span>${rt && rt.week ? `<em class="${rt.week > 0 ? 'up' : 'down'}">${rt.week > 0 ? '+' : ''}${rt.week}</em><i> esta semana</i>` : rt && rt.n < RATING_FIRME ? `provisional · ${rt.n || 0}/${RATING_FIRME}` : 'rating'}</span></div>
          ${sparkline(h.ratingHist && h.ratingHist.length ? h.ratingHist : (rt || {}).hist)}
          ${fases ? `<div class="hfases">${fases}</div>` : '<p class="vacio">Haz ejercicios y verás aquí cómo te va en cada fase.</p>'}
          ${worst ? `<p class="ipn-deb">Punto débil: <b>${esc(worst.label)}</b> · ${worst.pct} %</p>` : ''}
        </section>
        <button class="ipn eq" data-go="plan"><h4>${ico('escudo')}Tu equipo <i>Ficha ▸</i></h4>
          <b class="eq-nom">${esc(equipo || 'Sin equipo')}</b>
          <span class="hmons" id="homeMons"></span>
          <small class="ipn-sub">Lo que más te castiga</small>
          <ul class="hamz">${amenazas}</ul>
        </button>
        <button class="ipn err" data-go="repaso"><h4>${ico('repaso')}Tus errores <i>${pend ? `${pend} para hoy ▸` : 'Repasar ▸'}</i></h4>
          ${errores ? `<ul class="herr">${errores}</ul>` : '<p class="vacio">Aún no hay errores guardados: los que falles aparecerán aquí.</p>'}
          <small class="ipn-sub abajo">${(h.repaso || {}).total || 0} guardados en total</small>
        </button>
      </div>
    </div>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  const bp = box.querySelector('[data-practica]'); if (bp) bp.onclick = () => practicarCat(bp.dataset.practica);
  countUp(box.querySelector('.ipn .cnt'), +(rt && rt.r));
  pintarMons(box); pintarIconos(box);
  cicloPartidas(pend);
  verSemana(false);
}
/* v58: el consejo del día (de tu punto débil, uno distinto cada día) con un botón para practicarlo */
function consejoHTML(c, tipViejo){
  if (!c || !c.texto) return `<div class="pg-tip"><img src="${ROO_IMG}" alt="">${tipViejo}</div>`;
  return `<div class="consejo"><img src="${ROO_IMG}" alt=""><div class="cj-tx">
      <small>Consejo del día${c.tema ? ` · <b>${esc(c.tema)}</b>${c.pct != null ? ` <em>${c.pct} %</em>` : ''}` : ''}</small>
      <p>${esc(c.texto)}</p></div>
    ${c.cat ? `<button class="btn sm cj-btn" data-practica="${esc(c.cat)}">${ic('diana')} Practicar</button>` : `<button class="btn sm cj-btn" data-go="sesion">Entrenar</button>`}</div>`;
}
let FOCO_FORZADO = null;
function practicarCat(cat){
  FOCO_FORZADO = cat; MEZCLA = false;
  leaveHome(); $('#kind').value = 'focus'; newExercise();
}
/* los sprites pequeños de tu equipo */
async function pintarMons(box){
  for (const el of box.querySelectorAll('.hmon[data-mon]')) el.innerHTML = pkIcon(el.dataset.mon);
  const cont = box.querySelector('#homeMons');
  if (!cont) return;
  try {
    const t = await api('/api/team?path=' + encodeURIComponent($('#team').value));
    cont.innerHTML = (t.pokemon || []).map(n => `<span class="hmon">${pkIcon(n)}</span>`).join('');
  } catch(e){}
}
/* ---------------- entrenamiento libre (v52): la sesión y cuatro modos ---------------- */
async function showLibre(){
  const box = enterPage('libre');
  const D = await datosPortada();
  if (!$('.nav[data-kind="libre"].on')) return;
  box.innerHTML = `
    <div class="pg libre">
      <div class="pg-h"><div><small>Elige qué entrenar</small><h3>Entrenamiento libre</h3></div></div>
      <button class="acc-ses con-pk"${pkVar('lib-sesion')} data-go="sesion">${ico('sesion')}<span><small>Sesión de hoy · 15 min · la app elige</small><b>Entrenar ahora</b><em>${esc(sesionTxt(D))}</em></span>${pkImg('lib-sesion')}</button>
      <div class="lib4">${LIBRE.map(m => `<button class="lt con-pk"${pkVar(m.k)} data-go="${m.k}">${ico(m.k)}<span><b>${m.t}</b><small>${m.d}</small><em>${libreStat(m.k, D)}</em></span>${pkImg(m.k)}</button>`).join('')}</div>
      <div class="lib-dudas" hidden></div>
    </div>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  // v64: si marcaste algún veredicto con «No me convence», un aviso para revisarlo a fondo
  try {
    const st = await api('/api/dudas'), el = box.querySelector('.lib-dudas');
    if (st.pendientes && el) {
      el.innerHTML = `<button class="btn ghost">${ic('duda')} Tienes <b>${st.pendientes}</b> ${st.pendientes === 1 ? 'duda' : 'dudas'} por revisar a fondo · Mis dudas ▸</button>`;
      el.hidden = false;
      el.querySelector('button').onclick = () => { REV_FUENTE = 'dudas'; goNav('revision'); };
    }
  } catch(e){}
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
}
/* ---------------- puntos débiles y ejercicios dirigidos ---------------- */
let FOCUS = null;
try { FOCUS = localStorage.getItem('vgclab.focus') || null; } catch(e){}
/* v54: los puntos débiles, más visual: un anillo por tipo de decisión, de peor a mejor */
// v55: cada tipo de decisión con un objeto oficial que lo representa (sin emojis)
const WK_IT = {protect: 'banda', fakeout: 'kingsrock', target: 'scope', mega: 'mega', switch: 'eject', speedctrl: 'room', support: 'pantallas', priority: 'quickclaw', attack: 'muscle'};
function weakVisual(w){
  const min = w.minimo || 10;
  const cats = w.categorias.slice().sort((a, b) => {
    const fa = a.n >= min ? 0 : 1, fb = b.n >= min ? 0 : 1;
    return fa - fb || (a.pct ?? 101) - (b.pct ?? 101);
  });
  const anillo = c => {
    const firme = c.n >= min, v = c.pct ?? 0, R = 30, L = 2 * Math.PI * R;
    const col = !firme || c.pct === null ? 'var(--dim)' : v >= 80 ? 'var(--good)' : v >= 60 ? 'var(--ok)' : 'var(--bad)';
    const tr = c.reciente !== null && c.pct !== null && c.n >= 15 ? (c.reciente > c.pct + 4 ? '<em class="up">↗ mejorando</em>' : c.reciente < c.pct - 4 ? '<em class="down">↘ empeorando</em>' : '') : '';
    const peor = w.peor && w.peor.cat === c.cat;
    return `<div class="wkc${peor ? ' peor' : ''}${firme ? '' : ' poco'}" title="${c.n} situaciones · ${c.errores} fallos${c.rango ? ` · de verdad entre ${c.rango[0]} y ${c.rango[1]} %` : ''}">
      ${peor ? '<span class="wk-tag">Punto débil</span>' : ''}
      <svg viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="${R}" class="bg"/>
        <circle cx="38" cy="38" r="${R}" class="fg" style="stroke:${col};stroke-dasharray:${(L * v / 100).toFixed(1)} ${L.toFixed(1)}"/></svg>
      <span class="wk-n" style="color:${col}">${c.pct === null ? '–' : c.pct}<small>${c.pct === null ? '' : '%'}</small></span>
      <span class="wk-i">${it(WK_IT[c.cat])}</span>
      <b>${esc(c.label)}</b><small>${firme ? `${c.n} situaciones` : c.n ? `pocos datos (${c.n}/${min})` : 'sin datos aún'}</small>${tr}
    </div>`;
  };
  const rec = w.peor ? `<div class="wk-rec">${ic('diana')} Donde más fallas: <b>${esc(w.peor.label)}</b> · aciertas el ${w.peor.pct} %${w.peor.rango ? ` (de verdad entre el ${w.peor.rango[0]} y el ${w.peor.rango[1]} %)` : ''}. La sesión de hoy lo entrena.</div>`
    : `<div class="wk-rec">Aún hay pocos datos: con ${min} decisiones de un tipo te diré si es tu punto débil.</div>`;
  return rec + `<div class="wk-grid" style="--cols:${cats.length % 3 === 0 || cats.length > 6 ? 3 : cats.length % 2 === 0 ? 2 : 3}">${cats.map(anillo).join('')}</div>`;
}
function weakHTML(w){
  let h = '';
    if (w.peor) h += `<div class="wk-rec">${ic('diana')} Donde más fallas: <b>${esc(w.peor.label)}</b> (aciertas el ${w.peor.pct} %${w.peor.rango ? `, de verdad entre el ${w.peor.rango[0]} y el ${w.peor.rango[1]} %` : ''}). La sesión de hoy lo entrena.</div>`;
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

/* ---------------- Ajustes (v52) ---------------- */
async function showAjustes(){
  const box = enterPage('ajustes');
  let poke = null;
  try { poke = ((await api('/api/team?path=' + encodeURIComponent($('#team').value))).pokemon || [])[0]; } catch(e){}
  if (!$('.nav[data-kind="ajustes"].on')) return;
  const m = monFromName(poke || 'Pikachu');
  const op = (v, t, d) => `<button class="aj-op${AJ.sprites === v ? ' on' : ''}" data-sprites="${v}"><span class="aj-prev" data-v="${v}"></span><b>${t}</b><small>${d}</small></button>`;
  const sw = (input, t, d) => `<label class="aj-sw"><span><b>${t}</b><small>${d}</small></span>${input}<i></i></label>`;
  box.innerHTML = `
    <div class="pg ajustes">
      <div class="pg-h con-pk cab"${pkVar('ajustes')}><div><small>Se guardan en tu PC</small><h3>Ajustes</h3></div><span id="ajState2" class="aj-ok"></span>${pkImg('ajustes')}</div>
      <div class="aj-cols">
        <div class="aj-col">
          <section class="tile"><h4>Sprites</h4><div class="aj-ops">${op('animados', 'Animados 3D', 'Se mueven · algo pixelados')}${op('home', 'HOME', 'Nítidos · sin animación')}</div>
            <div class="aj-letra aj-tam"><span><b>Pokémon en combate</b><small>Tamaño en el campo</small></span>
              <div class="seg">${[['1', 'Normal'], ['1.2', 'Grande'], ['1.4', 'Muy grande']].map(([v, t]) => `<button data-tampk="${v}" class="${String(AJ.tamPk || 1) === v ? 'on' : ''}">${t}</button>`).join('')}</div></div></section>
          <section class="tile aj-fondo"><h4>Fondo del combate</h4>
            <button class="fd-act" id="ajFondo"><span class="fd-mini" style="${AJ.fondo && AJ.fondo !== 'vector' ? `background-image:url(${SD}fondos/${AJ.fondo})` : 'background-image:url(/img/fondo-campo.svg)'}"></span>
              <span><b id="ajFondoN">…</b><small>Elegir entre 20 fondos ▸</small></span></button></section>
        </div>
        <section class="tile aj-acc"><h4>Accesibilidad</h4>
          <div class="aj-letra"><span><b>Tamaño de letra</b><small>Toda la app</small></span>
            <div class="seg">${[['1', 'Normal'], ['1.1', 'Grande'], ['1.2', 'Muy grande']].map(([v, t]) => `<button data-letra="${v}" class="${String(AJ.letra || 1) === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
          <div class="ac-grid">
            ${[['animaciones', 'Animaciones', 'Ataques, golpes, escudos y entradas', 'anima'], ...ACCES].map(([k, t, d, i]) => {
              const on = k === 'animaciones' ? AJ.animaciones !== false : !!AJ[k];
              return `<button class="ac-t${on ? ' on' : ''}" data-acc="${k}" aria-pressed="${on}" title="${esc(d)}"><span class="ac-i">${ic(i)}</span><span><b>${t}</b><small>${d}</small></span><i class="ac-sw"></i></button>`;
            }).join('')}
          </div>
        </section>
        <section class="tile"><h4>Partida</h4>
          ${sw(`<input type="checkbox" id="ajMando"${AJ.mandoAB ? ' checked' : ''}>`, 'Mando: cambiar A y B', 'Si A te lleva atrás en vez de pulsar')}
          <label class="aj-f"><b>Usuario de Showdown</b><input id="ajUser2" value="${esc((AJ.showdown || []).join(', '))}" placeholder="tu usuario (varios, con comas)"></label>
          <div class="aj-pie"><button class="btn primary" id="ajSave2">Guardar</button><a href="#" id="ajEstado">Estado de la app (técnico) ▸</a></div>
          <button class="fd-act aj-sync" id="ajSync"><span class="sy-ico">${ic('sync')}</span><span><b id="ajSyncN">…</b><small>Sincronizar PC ↔ Thor ▸</small></span></button>
          <button class="fd-act aj-sync aj-off" id="ajOff" title="Baja de una vez todas las imágenes que la app puede necesitar (y, en la Thor, copia las del PC por la wifi)"><span class="sy-ico">${ic('descarga')}</span><span><b id="ajOffN">Mirando qué falta…</b><small id="ajOffS">Preparar para jugar sin internet ▸</small></span></button>
        </section>
      </div>
    </div>`;
  for (const el of box.querySelectorAll('.aj-prev')) {
    const antes = AJ.sprites; AJ.sprites = el.dataset.v; el.appendChild(spriteImg(m, false)); AJ.sprites = antes;
  }
  const ok = t => { const e = $('#ajState2'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); };
  for (const b of box.querySelectorAll('[data-sprites]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {sprites: b.dataset.sprites})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-sprites]')) x.classList.toggle('on', x === b);
    ok('✓ Sprites: ' + (AJ.sprites === 'home' ? 'HOME' : 'animados 3D'));
  };
  const guardar = async () => {
    try {
      AJ = Object.assign(AJ, await api('/api/ajustes', {showdown: $('#ajUser2').value, mandoAB: $('#ajMando').checked}));
      ok('✓ Guardado');
    } catch(e){ ok('Error: ' + e.message); }
  };
  $('#ajSave2').onclick = guardar;
  for (const b of box.querySelectorAll('[data-letra]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {letra: +b.dataset.letra})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-letra]')) x.classList.toggle('on', x === b);
    aplicarLetra(); ok('✓ Letra: ' + b.textContent.toLowerCase());
  };
  for (const b of box.querySelectorAll('[data-tampk]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {tamPk: +b.dataset.tampk})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-tampk]')) x.classList.toggle('on', x === b);
    aplicarTamPk(); ok('✓ Pokémon: ' + b.textContent.toLowerCase());
  };
  $('#ajMando').onchange = guardar;
  for (const b of box.querySelectorAll('[data-acc]')) b.onclick = async () => {
    const k = b.dataset.acc, nuevo = !b.classList.contains('on');
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {[k]: nuevo})); } catch(e){ ok('Error: ' + e.message); return; }
    b.classList.toggle('on', nuevo); b.setAttribute('aria-pressed', String(nuevo));
    document.body.classList.toggle('sin-anim', AJ.animaciones === false);
    aplicarAcces();
    ok(`✓ ${b.querySelector('b').textContent}: ${nuevo ? 'sí' : 'no'}`);
  };
  $('#ajEstado').onclick = ev => { ev.preventDefault(); goNav('estado'); };
  $('#ajFondo').onclick = () => goNav('fondos');
  $('#ajSync').onclick = () => goNav('sync');
  $('#ajOff').onclick = async () => { try { pintaOff(await api('/api/offline/preparar', {})); } catch(e){ ok('Error: ' + e.message); } sigueOff(); };
  api('/api/offline').then(o => { pintaOff(o); if (o.activo) sigueOff(); }).catch(() => {});
  api('/api/sync').then(S => { const e = $('#ajSyncN'); if (e) e.textContent = syncLinea(S); }).catch(() => {});
  nombreFondo(AJ.fondo).then(n => { const e = $('#ajFondoN'); if (e) e.textContent = n; });
}
/* v61: preparar para usar sin internet (imágenes de todos los equipos, fondos e iconos; en la Thor, copiadas del PC) */
let OFFPOLL = null;
function pintaOff(o){
  const b = $('#ajOffN'), sm = $('#ajOffS'); if (!b || !o) return;
  if (o.activo) {
    b.textContent = `${o.fase}… ${o.total ? Math.round(100 * o.hechos / o.total) : 0} %`;
    sm.textContent = o.total ? `${o.hechos} de ${o.total}${o.del_pc ? ` · ${o.del_pc} del PC` : ''}` : 'Un momento';
  } else if (o.fallo && o.faltan) { b.textContent = `Faltan ${o.faltan} imágenes`; sm.textContent = o.fallo; }
  else if (o.faltan === 0) { b.textContent = 'Lista para jugar sin internet'; sm.textContent = `${o.mb} MB de imágenes guardadas`; }
  else if (o.faltan != null) { b.textContent = `Faltan ${o.faltan} imágenes`; sm.textContent = `Preparar para jugar sin internet${o.pc ? ' (primero las copia del PC)' : ''} ▸`; }
  else { b.textContent = 'Sin conexión'; sm.textContent = 'Preparar para jugar sin internet ▸'; }
  $('#ajOff').classList.toggle('on', !!o.activo);
}
function sigueOff(){
  clearTimeout(OFFPOLL);
  OFFPOLL = setTimeout(async () => {
    if (!$('#ajOff')) return;
    try { const o = await api('/api/offline'); pintaOff(o); if (o.activo) sigueOff(); } catch(e){ sigueOff(); }
  }, 1000);
}
/* ---------------- fondo del combate (v54): galería para elegirlo ---------------- */
let FONDOS = null;
async function listaFondos(){
  if (!FONDOS) { try { FONDOS = (await api('/api/fondos')).fondos; } catch(e){ FONDOS = []; } }
  return FONDOS;
}
async function nombreFondo(id){
  if (!id || id === 'vector') return 'RooBot (dibujado)';
  return ((await listaFondos()).find(f => f.id === id) || {}).nombre || id;
}
async function showFondos(){
  const box = enterPage('fondos');
  const lista = await listaFondos();
  if (!$('.nav[data-kind="ajustes"].on')) return;
  const op = (id, nombre, url) => `<button class="fd${(AJ.fondo || 'vector') === id ? ' on' : ''}" data-f="${id}"><span style="background-image:url(${url})"></span><b>${esc(nombre)}</b></button>`;
  box.innerHTML = `
    <div class="pg fondos">
      <div class="pg-h con-pk cab cab2"${pkVar('fondos')}><div><small>Los oficiales son los de los juegos de 3DS (los usa Showdown); se descargan la primera vez</small><h3>Fondo del combate</h3></div>
        <div class="fd-pie"><span id="fdOk" class="aj-ok"></span><button class="btn" id="fdVolver">◂ Ajustes</button><button class="btn primary" id="fdProbar">Probar en un combate ▸</button></div>${pkImg('fondos')}</div>
      <div class="fd-grid">${op('vector', 'RooBot (dibujado)', '/img/fondo-campo.svg')}${lista.map(f => op(f.id, f.nombre, `${SD}fondos/${f.id}`)).join('')}</div>
    </div>`;
  for (const b of box.querySelectorAll('[data-f]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {fondo: b.dataset.f})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-f]')) x.classList.toggle('on', x === b);
    aplicarFondo();
    const e = $('#fdOk'); e.textContent = '✓ ' + (await nombreFondo(AJ.fondo)); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
  };
  // la que no se pueda descargar (sin internet), se marca
  for (const sp of box.querySelectorAll('.fd span')) {
    const m = /url\("?([^")]+)"?\)/.exec(sp.style.backgroundImage); if (!m) continue;
    const im = new Image(); im.onerror = () => sp.classList.add('sin'); im.src = m[1];
  }
  $('#fdVolver').onclick = () => goNav('ajustes');
  $('#fdProbar').onclick = () => goNav('posiciones');
  const fg = box.querySelector('.fd-grid'); if (fg) { fg.style.maxHeight = 'none'; requestAnimationFrame(() => encajar(fg, 150)); }
}
/* ---------------- Información (v52): cómo funciona y cómo usarla ---------------- */
const INFO = [
  {k: 'empezar', t: 'Cómo entrenar', h: `
    <p class="lead">Juega, analiza y entrena: el ciclo de cada día.</p>
    <ol><li><b>Juega</b> en Showdown con tu equipo (sube las repeticiones).</li>
      <li><b>Tus partidas</b>: la app las encuentra sola y marca tus errores.</li>
      <li><b>Sesión de hoy</b> (15 min): la app elige qué entrenar y en qué orden.</li></ol>
    <p>Lo que falles se guarda solo para repasarlo. Mejor <b>un rato cada día</b> que mucho de golpe.</p>`},
  {k: 'posiciones', t: 'Posiciones', h: `
    <p class="lead">Una situación de combate en la que equivocarse cuesta. Eliges qué hace cada uno de tus Pokémon.</p>
    <ul><li>El rival es un equipo real del metajuego; de él sólo ves su hoja, como en torneo.</li>
      <li>A veces la posición es de <b>tu punto débil</b> o <b>contra tus amenazas</b> (lo pone encima del campo).</li>
      <li>Al confirmar ves el turno jugado y el <b>por qué</b> en 3 líneas.</li></ul>`},
  {k: 'veredicto', t: 'Veredictos', h: `
    <p class="lead">Cómo juzga la app tu jugada.</p>
    <dl><dt class="v-good">Correcta</dt><dd>De las mejores (o casi igual de buena).</dd>
      <dt class="v-ok">Aceptable</dt><dd>Algo peor, pero la diferencia es pequeña.</dd>
      <dt class="v-bad">Error</dt><dd>Pierdes bastante. Se guarda para repasar.</dd>
      <dt class="v-ok">Dudosa</dt><dd>Mirando dos turnos no está claro: no cuenta como fallo.</dd>
      <dt class="v-ok">Discutible</dt><dd>Jugada de plan (proteger, cambiar…) que el cálculo de un turno infravalora.</dd></dl>
    <p>Para juzgar, la app simula cada jugada tuya contra cada respuesta del rival con el simulador de Showdown.</p>`},
  {k: 'rating', t: 'El rating', h: `
    <p class="lead">Un número tipo <b>Elo</b>: empieza en 1500 y sube o baja con cada ejercicio.</p>
    <ul><li>Cada ejercicio tiene una <b>dificultad</b> (1000–2000): más alta si la jugada que tienta pierde mucho.</li>
      <li>Según tu rating y esa dificultad, la app espera unos puntos. <b>Si sacas más, subes; si sacas menos, bajas.</b></li>
      <li>Las primeras 30 decisiones se mueve más rápido (es <b>provisional</b>).</li>
      <li>Hay uno de posiciones y otro de team preview; el que ves es la media, pesada por cuántas has hecho.</li>
      <li><b>No cuentan</b>: los repasos, las velocidades, las jugadas dudosas o discutibles.</li></ul>`},
  {k: 'preview', t: 'Team preview', h: `
    <p class="lead">Eliges tus 4 contra un equipo del metajuego: los 2 primeros salen de lead.</p>
    <ul><li>La nota mezcla el turno 1 de tu lead (40 %), partidas simuladas de tus 4 (40 %) y cómo cubren lo que suele traer el rival (20 %).</li>
      <li>Las mejores opciones se simulan varias veces y con su lead: la nota no depende de la suerte.</li>
      <li><b>Bo3</b>: en la partida 2 y 3 sabes qué trajo antes.</li></ul>`},
  {k: 'debil', t: 'Punto débil', h: `
    <p class="lead">El tipo de decisión en el que más fallas (proteger, Fake Out, elegir objetivo, la Mega…).</p>
    <ul><li>Sale de tus ejercicios, repasos y partidas analizadas.</li>
      <li>Hacen falta <b>10 decisiones</b> de un tipo para decidirlo; junto al % ves entre qué valores está de verdad.</li>
      <li>La sesión de hoy y «Posiciones» lo entrenan solos.</li></ul>`},
  {k: 'partidas', t: 'Tus partidas', h: `
    <p class="lead">Analiza tus repeticiones de Showdown, turno a turno.</p>
    <ul><li>Pon tu usuario en <b>Ajustes</b>: las busca solas (sólo las <b>subidas</b>).</li>
      <li>Cada turno sale como buena, imprecisión o error; pulsa uno para verlo y practicarlo.</li>
      <li>Tus errores pasan a «Repasar errores» y cuentan para tu punto débil.</li></ul>`},
  {k: 'otros', t: 'Más cosas', h: `
    <ul><li><b>Repasar errores</b>: vuelven a los 1, 3, 7 y 21 días; tras acertarlos 4 veces, dominados.</li>
      <li><b>Velocidades y daños</b>: preguntas rápidas con tu equipo; las que falles vuelven.</li>
      <li><b>Mi equipo</b>: añade el tuyo por pokepaste; su ficha muestra amenazas, leads y la hoja para el torneo.</li>
      <li><b>Sincronizar PC ↔ Thor</b> (Ajustes): por la wifi de casa. En el PC activa «Recibir»; en la Thor busca el PC, pon el código y listo. Después se sincroniza sola al abrir la app y cada 10 minutos.</li>
      <li><b>Con mando o flechas</b>: cruceta o joystick para moverte, A para pulsar, B para volver, L/R para cambiar de sección, Start para la sesión de hoy. Si A y B van al revés, cámbialos en Ajustes.</li></ul>`},
];
function showInfo(tema){
  const box = enterPage('info');
  const t = INFO.find(x => x.k === tema) || INFO[0];
  box.innerHTML = `
    <div class="pg info">
      <div class="pg-h con-pk cab"${pkVar('info')}><div><small>Cómo funciona RooBot</small><h3>Información</h3></div>${pkImg('info')}</div>
      <div class="inf">
        <nav>${INFO.map(x => `<button data-t="${x.k}" class="${x === t ? 'on' : ''}">${x.t}</button>`).join('')}</nav>
        <article class="tile"><h4>${t.t}</h4>${t.h}</article>
      </div>
    </div>`;
  for (const b of box.querySelectorAll('[data-t]')) b.onclick = () => showInfo(b.dataset.t);
}

/* ---------------- medallas (v54): 42 logros con las medallas de gimnasio, por regiones ---------------- */
const MED_IMG = n => `/img/medallas/medalla-${String(n).padStart(2, '0')}.png`;
async function showMedallas(){
  const box = enterPage('medallas');
  let L; try { L = await api('/api/logros'); } catch(e){ box.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  if (!$('.nav[data-kind="medallas"].on')) return;
  marcarMedallas(L);
  const R = 34, LR = 2 * Math.PI * R;
  const med = x => `<div class="med${x.ok ? ' ok' : ''}" tabindex="0" data-id="${esc(x.id)}">
      <span class="med-c"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="${R}" class="bg"/>${x.ok ? '' : `<circle cx="40" cy="40" r="${R}" class="fg" style="stroke-dasharray:${(LR * x.pct / 100).toFixed(1)} ${LR.toFixed(1)}"/>`}</svg>
      <img src="${MED_IMG(x.medalla)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'sinimg'}))"></span>
      <small>${esc(x.titulo)}</small>${x.ok ? '' : `<em>${x.pct} %</em>`}</div>`;
  box.innerHTML = `
    <div class="pg medallas">
      <div class="pg-h con-pk cab cab2"${pkVar('medallas')}><div><small>Cada logro es una medalla de gimnasio</small><h3>Medallas <span class="med-tot">${L.hechos} / ${L.total}</span></h3></div>
        <button class="btn" id="medSemana">Resumen de la semana ▸</button>${pkImg('medallas')}</div>
      <div class="med-regs">${L.regiones.map(r => `<section class="tile med-reg"><h4>${esc(r.nombre)} <span>${esc(r.desc)} · ${r.hechos}/${r.total}</span></h4>
        <div class="med-fila">${L.logros.filter(x => x.region === r.id).map(med).join('')}</div></section>`).join('')}</div>
    </div>`;
  $('#medSemana').onclick = () => verSemana(true);
  const mr = box.querySelector('.med-regs'); if (mr) requestAnimationFrame(() => encajar(mr, 150));
  // al pasar el ratón (o con el foco): qué hay que hacer para conseguirla y cuánto llevas
  for (const el of box.querySelectorAll('.med[data-id]')) {
    const x = L.logros.find(y => y.id === el.dataset.id); if (!x) continue;
    const reg = (L.regiones.find(r => r.id === x.region) || {}).nombre || '';
    const html = `<div class="med-tip${x.ok ? ' ok' : ''}"><img src="${MED_IMG(x.medalla)}" alt="" onerror="this.remove()"><div>
      <small>${esc(reg)} · ${x.ok ? 'conseguida' + (x.fecha ? ' el ' + esc(new Date(x.fecha + 'T12:00').toLocaleDateString('es-ES', {day: 'numeric', month: 'long'})) : '') : 'por conseguir'}</small>
      <b>${esc(x.titulo)}</b><p>${x.ok ? '' : 'Para conseguirla: '}${esc(x.desc)}.</p>
      <div class="mt-bar"><i style="width:${x.pct}%"></i></div><span class="mt-n"><b>${Math.min(x.valor, x.umbral)}</b> / ${x.umbral}${x.ok ? '' : ` · te faltan ${x.umbral - x.valor}`}</span></div></div>`;
    el.onmouseenter = el.onfocus = () => tipEncima(el, html);
    el.onmouseleave = el.onblur = hideTip;
  }
}
function marcarMedallas(L){
  const c = $('#medCnt'); if (!c) return;
  let vistas = 0; try { vistas = +localStorage.getItem('roobot.medVistas') || 0; } catch(e){}
  if ($('.nav[data-kind="medallas"].on')) { try { localStorage.setItem('roobot.medVistas', L.hechos); } catch(e){} vistas = L.hechos; }
  c.textContent = L.hechos > vistas ? L.hechos - vistas : '';
}
/* tras cada ejercicio y al abrir la portada: si hay medallas nuevas, se avisa */
async function comprobarMedallas(){
  let L; try { L = await api('/api/logros'); } catch(e){ return; }
  marcarMedallas(L);
  for (const [i, x] of L.nuevos.entries()) setTimeout(() => avisoMedalla(x), 600 + i * 3400);
}
function avisoMedalla(x){
  const d = document.createElement('div'); d.className = 'med-aviso'; d.setAttribute('role', 'status');
  d.innerHTML = `<img src="${MED_IMG(x.medalla)}" alt="" onerror="this.remove()"><span><small>¡Nueva medalla!</small><b>${esc(x.titulo)}</b><em>${esc(x.desc)}</em></span>`;
  d.onclick = () => { d.remove(); goNav('medallas'); };
  document.body.appendChild(d);
  setTimeout(() => d.classList.add('fuera'), 3000); setTimeout(() => d.remove(), 3500);
}
/* ---------------- resumen de la semana (v54): la semana pasada, una vez por semana al abrir la app ---------------- */
async function verSemana(forzar){
  let S; try { S = await api('/api/semana'); } catch(e){ return; }
  let visto = ''; try { visto = localStorage.getItem('roobot.semanaVista') || ''; } catch(e){}
  if (!forzar && (visto === S.semana || !S.ejercicios)) return;
  try { localStorage.setItem('roobot.semanaVista', S.semana); } catch(e){}
  const f = d => new Date(d + 'T12:00').toLocaleDateString('es-ES', {day: 'numeric', month: 'short'});
  // v71: sin semana anterior (0 ejercicios) no hay con qué comparar
  const flecha = (a, b, hay = true) => !hay || a == null || b == null || a === b ? '' : `<em class="${a > b ? 'up' : 'down'}" title="frente a la semana anterior">${a > b ? '▲' : '▼'} ${Math.abs(a - b)}</em>`;
  const dr = S.ratingIni != null && S.ratingFin != null ? S.ratingFin - S.ratingIni : null;
  const m = document.createElement('div'); m.className = 'sem-modal';
  m.innerHTML = `<div class="sem-card" role="dialog" aria-label="Resumen de la semana">
    <button class="sem-x" aria-label="Cerrar">✕</button>
    <small>Tu semana · ${f(S.desde)} – ${f(S.hasta)}</small><h3>${S.ejercicios ? (dr > 0 ? '¡Buena semana!' : 'Resumen de la semana') : 'Semana sin entrenar'}</h3>
    ${S.ejercicios ? `<div class="sem-cifras">
      <div><b>${S.ejercicios}</b><span>ejercicios ${flecha(S.ejercicios, S.antes, S.antes > 0)}</span></div>
      <div><b>${S.dias}</b><span>${S.dias === 1 ? 'día' : 'días'} entrenando</span></div>
      <div><b>${S.acierto ?? '–'}${S.acierto != null ? ' %' : ''}</b><span>aciertos ${flecha(S.acierto, S.aciertoAntes, S.antes > 0)}</span></div>
      <div><b class="${dr > 0 ? 'up' : dr < 0 ? 'down' : ''}">${dr == null ? '–' : (dr > 0 ? '+' : '') + dr}</b><span>rating${S.ratingFin ? ` · ${S.ratingFin}` : ''}</span></div></div>
      ${S.mejor ? `<p class="sem-l bien">${ic('sube')}<span>Lo mejor: <b>${esc(S.mejor.nombre)}</b>, ${S.mejor.pct} % de aciertos${S.mejor.antes != null ? ` (la semana anterior, ${S.mejor.antes} %)` : ''}.</span></p>` : ''}
      ${S.peor ? `<p class="sem-l mal">${ic('diana')}<span>A mejorar: <b>${esc(S.peor.nombre)}</b>, ${S.peor.pct} % de aciertos. Esta semana la sesión te pondrá más de eso.</span></p>` : ''}
      ${S.medallas.length ? `<div class="sem-med">${S.medallas.map(x => `<span><img src="${MED_IMG(x.medalla)}" alt="" onerror="this.remove()">${esc(x.titulo)}</span>`).join('')}</div>` : ''}`
      : '<p>La semana pasada no hiciste ejercicios. Una sesión corta al día rinde más que una larga de vez en cuando.</p>'}
    <div class="sem-pie"><button class="btn primary">Vamos ▸</button></div></div>`;
  const esc_ = e => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => { m.remove(); removeEventListener('keydown', esc_); };
  m.onclick = e => { if (e.target === m) cerrar(); };
  m.querySelector('.sem-x').onclick = cerrar; m.querySelector('.sem-pie .btn').onclick = cerrar;
  addEventListener('keydown', esc_);
  document.body.appendChild(m);
}

/* ---------------- sincronizar PC ↔ Thor por la wifi de casa (v55) ---------------- */
function syncCuando(t){
  const m = Math.round((Date.now() / 1000 - t) / 60);
  return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
}
function syncLinea(S){
  if (S.ultima) return `Última: ${syncCuando(S.ultima.t)}`;
  if (S.recibiendo) return 'Recibiendo en la wifi';
  if (S.destino) return `Con ${S.destino_nombre || S.destino}`;
  return 'Sin configurar';
}
async function showSync(){
  const box = enterPage('ajustes');
  let S; try { S = await api('/api/sync'); } catch(e){ box.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  const pinta = () => {
    const ult = S.ultima ? `<div class="sy-ult">${ic('dos')} Última sincronización ${syncCuando(S.ultima.t)}${S.ultima.con || S.ultima.desde ? ` con <b>${esc(S.ultima.con || S.ultima.desde)}</b>` : ''}: ${S.ultima.ejercicios} ejercicios, ${S.ultima.errores} errores por repasar y ${S.ultima.partidas} partidas en total.</div>` : '';
    box.innerHTML = `<div class="pg ajustes sync">
      <div class="pg-h con-pk cab cab2"${pkVar('sync')}><div><small>Por la wifi de casa, sin internet ni cuentas</small><h3>Sincronizar PC ↔ Thor</h3></div><button class="btn" id="syVolver">◂ Ajustes</button>${pkImg('sync')}</div>
      ${ult}${S.error ? `<div class="rv bad">${ic('alerta')} ${esc(S.error)}</div>` : ''}
      <div class="aj-cols">
        <section class="tile"><h4>Este RooBot recibe <small>(el PC)</small></h4>
          <label class="aj-sw"><span><b>Recibir de la Thor</b><small>Abre el puerto ${S.puerto} sólo en tu red de casa, con código</small></span><input type="checkbox" id="syRec"${S.recibir ? ' checked' : ''}><i></i></label>
          ${S.recibir ? (S.recibiendo ? `<div class="sy-cod"><small>En la Thor, busca este PC o escribe:</small><div><span>IP</span><b>${esc((S.ips || [])[0] || '¿?')}</b></div><div><span>Código</span><b class="big">${esc(S.codigo)}</b></div>
              <button class="lnk" id="syNuevo">Cambiar el código</button></div>
              <p class="sy-nota">La primera vez, Windows puede preguntar si Python puede usar la red: acepta en <b>redes privadas</b>.</p>`
            : `<div class="rv bad">${ic('alerta')} ${esc(S.error_recibir || 'No pude empezar a recibir')}</div>`) : '<p class="sy-nota">Actívalo en el PC. La Thor le mandará su progreso y se llevará el del PC: los dos quedan igual.</p>'}
        </section>
        <section class="tile"><h4>Este RooBot envía <small>(la Thor)</small></h4>
          <div class="sy-dest">${S.destino ? `<div class="sy-con">${ic('sync')}<span><b>${esc(S.destino_nombre || S.destino)}</b><small>${esc(S.destino)}${S.tiene_codigo ? ' · código guardado' : ' · falta el código'}</small></span></div>` : '<p class="sy-nota">Elige el PC: búscalo en la wifi o escribe su IP.</p>'}</div>
          <div class="row"><button class="btn" id="syBuscar">${ic('sync')} Buscar en la wifi</button><span id="syEnc" class="sy-enc"></span></div>
          <div class="sy-form"><label>IP del PC<input id="syIp" placeholder="192.168.1.23" value="${esc(S.destino || '')}" inputmode="decimal"></label>
            <label>Código<input id="syCod" placeholder="6 cifras" inputmode="numeric" maxlength="6"></label></div>
          <label class="aj-sw"><span><b>Sincronizar sola</b><small>Al abrir la app y cada 10 minutos, si el PC está</small></span><input type="checkbox" id="syAuto"${S.auto ? ' checked' : ''}><i></i></label>
          <div class="row"><button class="btn primary" id="syAhora">Sincronizar ahora</button><span id="syEst" class="aj-ok"></span></div>
        </section>
      </div></div>`;
    $('#syVolver').onclick = () => goNav('ajustes');
    $('#syRec').onchange = async e => { S = await api('/api/sync/ajustes', {recibir: e.target.checked}); pinta(); };
    const nv = $('#syNuevo'); if (nv) nv.onclick = async () => { S = await api('/api/sync/ajustes', {nuevo_codigo: true}); pinta(); };
    $('#syAuto').onchange = async e => { S = await api('/api/sync/ajustes', {auto: e.target.checked}); };
    $('#syBuscar').onclick = async () => {
      const enc = $('#syEnc'); enc.innerHTML = '<span class="spin" style="display:inline-block"></span> Buscando…';
      try {
        const r = await api('/api/sync/buscar');
        enc.innerHTML = r.encontrados.length ? r.encontrados.map(x => `<button class="btn sm" data-ip="${esc(x.ip)}" data-n="${esc(x.nombre)}">${esc(x.nombre)} · ${esc(x.ip)}</button>`).join('')
          : 'No encuentro ninguno: ¿está «Recibir» activado en el PC? Si no, escribe su IP.';
        for (const b of enc.querySelectorAll('[data-ip]')) b.onclick = () => { $('#syIp').value = b.dataset.ip; $('#syIp').dataset.n = b.dataset.n; $('#syCod').focus(); };
      } catch(e){ enc.textContent = e.message; }
    };
    $('#syAhora').onclick = async () => {
      const est = $('#syEst'), ip = $('#syIp').value.trim(), cod = $('#syCod').value.trim();
      try {
        if (ip && (ip !== S.destino || cod)) S = await api('/api/sync/ajustes', Object.assign({destino: ip, destino_nombre: $('#syIp').dataset.n || ''}, cod ? {codigo_destino: cod} : {}));
        est.textContent = 'Sincronizando…'; est.classList.add('show');
        S = await api('/api/sync/ahora', {});
        pinta(); loadHistory();
      } catch(e){ S.error = e.message; pinta(); }
    };
  };
  pinta();
}
