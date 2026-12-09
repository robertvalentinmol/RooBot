/* RooBot · la portada y los puntos débiles. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- inicio: la sesión de hoy y cómo vas ---------------- */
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
  const hr = new Date().getHours(), saludo = hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
  const fecha = new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'});
  const tip = worst ? `<b>Hoy toca ${esc(worst.label.toLowerCase())}:</b> aciertas el ${worst.pct} % de esas decisiones. ${pend ? `Empezamos por tus ${Math.min(pend, 4)} errores pendientes y luego te pongo posiciones donde eso decide.` : 'Te pongo posiciones donde eso decide.'}`
    : pend ? `<b>Tienes ${pend} errores por repasar.</b> Empezamos por ellos y luego vamos con posiciones críticas.` : '<b>¡Vamos!</b> Una sesión corta cada día rinde más que una larga de vez en cuando.';
  const equipo = (($('#team').selectedOptions[0] || {}).textContent || '').replace(/^★\s*/, '');
  box.innerHTML = `
    ${SESSION && !SESSION.active && SESSION.report ? `<div class="hlast">${SESSION.report}</div>` : ''}
    <div class="hhead"><div><small>${esc(fecha)}</small><h3>${saludo}</h3></div>${rooHTML(tip, worst || pend ? 'tip' : 'good', 64)}</div>
    <div class="hero ciclo">
      <span class="kicker">Tu entrenamiento · juega, analiza y entrena</span>
      <div class="cic dos">
        <button class="cic-p" id="cicPartidas" data-go="replay"><i>1</i><span>Tus partidas</span><b id="cicPartB">…</b><small id="cicPartS">Buscando en Showdown</small></button>
        <button class="cic-p ses" data-go="sesion"><i>2</i><span>Sesión de hoy · 15 min · con ${esc(equipo || 'tu equipo')}</span>
          <b>${pend ? `Tus ${Math.min(pend, 4)} errores, tu punto débil y tus amenazas` : 'Tu punto débil, tus amenazas y un team preview'}</b><small>Empezar ▸</small></button>
      </div>
    </div>
    <div class="hline">
      <span><b class="cnt">${rt ? rt.r : '–'}</b> rating${rt && rt.week ? ` <em class="${rt.week > 0 ? 'up' : 'down'}">${rt.week > 0 ? '+' : ''}${rt.week}</em>` : ''}</span>
      <span>🔥 <b>${ra.actual || 0}</b> ${ra.actual === 1 ? 'día seguido' : 'días seguidos'}</span>
      ${worst ? `<span>Punto débil: <b>${esc(worst.label)}</b> (${worst.pct} %)</span>` : ''}
      ${pend ? `<span><b>${pend}</b> errores por repasar</span>` : ''}
    </div>
    <details class="libre"><summary>Práctica libre</summary><div class="libre-b">
      <button class="btn" data-go="posiciones">Posiciones</button><button class="btn" data-go="preview">Team preview</button>
      <button class="btn" data-go="repaso">Repasar errores${pend ? ` (${pend})` : ''}</button><button class="btn" data-go="quiz">Velocidades y daños</button>
    </div></details>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  countUp(box.querySelector('.cnt'), +(rt && rt.r));
  cicloPartidas(pend);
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
    if (w.peor) h += `<div class="wk-rec">🎯 Donde más fallas: <b>${esc(w.peor.label)}</b> (aciertas el ${w.peor.pct} %). La sesión de hoy lo entrena.</div>`;
    else h += '<div class="wk-rec">Aún hay pocos datos: entrena un poco y aquí verás en qué fallas más.</div>';
    const cats = w.categorias.slice().sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    cats.forEach((c, i) => {
      if (i === 5) h += `<details class="wk-more"><summary>Ver las ${cats.length}</summary>`;
      const col = c.pct === null ? 'var(--dim)' : c.pct >= 80 ? 'var(--good)' : c.pct >= 60 ? 'var(--ok)' : 'var(--bad)';
      const trend = c.reciente !== null && c.pct !== null && c.n >= 15 ? (c.reciente > c.pct + 4 ? ' ↗' : c.reciente < c.pct - 4 ? ' ↘' : '') : '';
      h += `<div class="wk-row"><div><b>${esc(c.label)}</b></div>
        <div class="bar2"><i style="width:${c.pct ?? 0}%;background:${col}"></i></div>
        <div style="font-weight:700;color:${col}" title="${c.n} situaciones · ${c.errores} fallos">${c.pct === null ? '–' : c.pct + ' %'}${trend}</div></div>`;
    });
    if (cats.length > 5) h += '</details>';
  return h;
}
