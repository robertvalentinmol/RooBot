/* RooBot · la portada y los puntos débiles. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- inicio: la sesión de hoy y cómo vas ---------------- */
function homeIcon(k){ const sv = document.querySelector(`#rail .nav[data-kind="${k}"] svg`); return sv ? sv.outerHTML : ''; }
function sparkline(vals){
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), sp = Math.max(1, hi - lo);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 300).toFixed(1)},${(36 - (v - lo) / sp * 30).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 300 40" preserveAspectRatio="none" role="img" aria-label="Evolución del rating"><polyline points="${pts}"/></svg>`;
}
async function showHome(){
  relojStop();
  clearTimeout(POLL); clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false); showProgress(false);
  showSessionCard(false);
  for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#progCard']) $(id).style.display = 'none';
  document.body.classList.add('home');
  const box = $('#homeCard'); box.style.display = '';
  markNav('inicio');
  setStatus('');
  let h = {}, w = {};
  try { [h, w] = await Promise.all([api('/api/history'), api('/api/weak').catch(() => ({}))]); } catch(e){}
  const rt = (h.rating || {}).general, pend = (h.repaso || {}).pendientes || 0, worst = w.peor, ra = h.racha || {};
  const plan = SESS_PLAN.map(([k, n]) => k === 'repaso' ? [k, Math.min(n, pend)] : [k, n]).filter(([, n]) => n > 0);
  const hr = new Date().getHours(), saludo = hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
  const fecha = new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'});
  const tip = worst ? `<b>Hoy toca ${esc(worst.label.toLowerCase())}:</b> aciertas el ${worst.pct} % de esas decisiones. ${pend ? `Empezamos por tus ${Math.min(pend, 4)} errores pendientes y luego te pongo posiciones donde eso decide.` : 'Te pongo posiciones donde eso decide.'}`
    : pend ? `<b>Tienes ${pend} errores por repasar.</b> Empezamos por ellos y luego vamos con posiciones críticas.` : '<b>¡Vamos!</b> Una sesión corta cada día rinde más que una larga de vez en cuando.';
  const STR = {repaso: 'errores para repasar', mixto: 'posiciones críticas', preview: 'team preview', quiz: 'velocidades y daños'};
  const cal = (ra.semanas || []).map(wk => `<div class="cal-w">${wk.map(d => `<span class="${d.hoy ? 'hoy' : d.futuro ? 'fut' : d.ok ? 'si' : ''}" title="${d.d}"></span>`).join('')}</div>`).join('');
  box.innerHTML = `
    ${SESSION && !SESSION.active && SESSION.report ? `<div class="hlast">${SESSION.report}</div>` : ''}
    <div class="hhead"><div><small>${esc(fecha)}</small><h3>${saludo}</h3></div>${rooHTML(tip, worst || pend ? 'tip' : 'good', 64)}</div>
    <div class="hero ciclo">
      <span class="kicker">Tu entrenamiento · juega, analiza, repasa</span>
      <div class="cic">
        <button class="cic-p" id="cicPartidas" data-go="replay"><i>1</i><span>Tus partidas</span><b id="cicPartB">…</b><small id="cicPartS">Buscando en Showdown</small></button>
        <button class="cic-p ${pend ? '' : 'ok'}" data-go="repaso"><i>2</i><span>Repasar errores</span><b>${pend ? `${pend} pendientes` : '✓ Al día'}</b><small>${pend ? 'Repasar ahora ▸' : 'Sin errores por repasar'}</small></button>
        <button class="cic-p ses" data-go="sesion"><i>3</i><span>Sesión de hoy · 15 min</span><b>${plan.reduce((a, [, n]) => a + n, 0)} ejercicios</b><small>Empezar ▸</small></button>
      </div>
    </div>
    <div class="htiles dos">
      <div class="htile"><span>Rating</span><div><b class="cnt" data-to="${rt ? rt.r : ''}">${rt ? rt.r : '–'}</b>${rt && rt.week ? `<em class="${rt.week > 0 ? 'up' : 'down'}">${rt.week > 0 ? '+' : ''}${rt.week} esta semana</em>` : ''}</div>${sparkline(h.ratingHist)}</div>
      <button class="htile act" ${worst ? `data-cat="${worst.cat}"` : 'data-go="progreso"'}><span>Tu punto débil</span><div><b class="sm">${worst ? esc(worst.label) : 'Pocos datos todavía'}</b></div>
        ${worst ? `<div class="hbar"><i style="width:${worst.pct}%"></i></div><small><span class="muted">aciertas el ${worst.pct} %</span> Entrenarlo ▸</small>` : '<small>Mi progreso ▸</small>'}</button>
    </div>
    <div class="hrow2">
      <section class="hcard2 racha"><div class="rk-l"><div class="rk-n"><svg viewBox="0 0 24 24" aria-hidden="true">${TYPE_ICON.Fire}</svg><b>${ra.actual || 0} ${ra.actual === 1 ? 'día' : 'días'}</b></div>
        <span>seguidos entrenando</span><small>Tu mejor racha: <b>${ra.mejor || 0} días</b></small><small>Este mes: <b>${ra.sesionesMes || 0} ${ra.sesionesMes === 1 ? 'sesión' : 'sesiones'}</b></small></div>
        <div class="cal"><div class="cal-h">${'LMXJVSD'.split('').map(x => `<span>${x}</span>`).join('')}</div>${cal}</div></section>
      <section class="hcard2 equipo"><div class="eq-h"><b>${esc(($('#team').selectedOptions[0] || {}).textContent || '')}</b><span><button class="lnk" id="eqNew">＋ Añadir equipo</button><button class="lnk" id="eqChange">Cambiar ▸</button></span></div>
        <div id="eqAdd" class="eqadd" hidden></div>
        <div class="eq-mons" id="eqMons"></div><small class="muted">Válido en ${esc((document.querySelector('.brand small') || {}).textContent || '').replace(/^.*·\s*/, '')}</small></section>
    </div>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  wireWeak(box);
  countUp(box.querySelector('.cnt'), +(rt && rt.r));
  $('#eqNew').onclick = () => addTeamForm(box);
  cicloPartidas(pend);
  $('#eqChange').onclick = () => { $('#team').focus(); $('#team').showPicker && $('#team').showPicker(); };
  try {
    const t = await api('/api/team?path=' + encodeURIComponent($('#team').value));
    $('#eqMons').innerHTML = '';
    for (const n of t.pokemon || []) { const d = document.createElement('div'); d.className = 'eqm'; d.appendChild(iconImg(monFromName(n))); d.insertAdjacentHTML('beforeend', `<span>${esc(n)}</span>`); $('#eqMons').appendChild(d); }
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
    if (w.peor) h += `<div class="wk-rec">🎯 Donde más fallas: <b>${esc(w.peor.label)}</b> (aciertas el ${w.peor.pct} %). <button class="btn primary" data-cat="${w.peor.cat}" style="margin-left:8px;padding:5px 12px">Entrenarlo</button></div>`;
    else h += '<div class="wk-rec">Aún hay pocos datos: entrena un poco y aquí verás en qué fallas más.</div>';
    const cats = w.categorias.slice().sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    cats.forEach((c, i) => {
      if (i === 5) h += `<details class="wk-more"><summary>Ver las ${cats.length}</summary>`;
      const col = c.pct === null ? 'var(--dim)' : c.pct >= 80 ? 'var(--good)' : c.pct >= 60 ? 'var(--ok)' : 'var(--bad)';
      const trend = c.reciente !== null && c.pct !== null && c.n >= 15 ? (c.reciente > c.pct + 4 ? ' ↗' : c.reciente < c.pct - 4 ? ' ↘' : '') : '';
      h += `<div class="wk-row"><div><b>${esc(c.label)}</b></div>
        <div class="bar2"><i style="width:${c.pct ?? 0}%;background:${col}"></i></div>
        <div style="font-weight:700;color:${col}" title="${c.n} situaciones · ${c.errores} fallos">${c.pct === null ? '–' : c.pct + ' %'}${trend}</div>
        <div><button class="btn" data-cat="${c.cat}">Entrenar</button></div></div>`;
    });
    if (cats.length > 5) h += '</details>';
  return h;
}
function wireWeak(box){ for (const b of box.querySelectorAll('[data-cat]')) b.onclick = () => trainFocus(b.dataset.cat); }
function trainFocus(cat){
  FOCUS = cat; try { localStorage.setItem('vgclab.focus', cat); } catch(e){}
  $('#kind').value = 'focus';
  newExercise();
}
