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
};
const pkImg = k => PK[k] ? `<img class="pk" src="${SD}home/menu-${PK[k][0]}.png" alt="" draggable="false" onerror="this.remove()">` : '';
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
  const fecha = new Date().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long'});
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
  const errores = (h.errores || []).slice(0, 4).map(e => `<li><small>${esc(e.fecha)}${e.rival ? ' · ' + esc(e.rival) : ''}</small><span class="mal">✗ ${esc(e.eleccion)}</span><span class="bien">✓ ${esc(e.mejor)}</span></li>`).join('');
  box.innerHTML = `
    ${SESSION && !SESSION.active && SESSION.report ? `<div class="hlast">${SESSION.report}</div>` : ''}
    <div class="pg inicio">
      <div class="pg-h"><div><small>${esc(fecha)}</small><h3>${saludo}</h3></div>
        <div class="pg-tip"><img src="${ROO_IMG}" alt="">${tip}</div></div>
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
  countUp(box.querySelector('.ipn .cnt'), +(rt && rt.r));
  pintarMons(box);
  cicloPartidas(pend);
  verSemana(false);
}
/* los sprites pequeños de tu equipo */
async function pintarMons(box){
  for (const el of box.querySelectorAll('.hmon[data-mon]')) el.appendChild(iconImg(monFromName(el.dataset.mon)));
  const cont = box.querySelector('#homeMons');
  if (!cont) return;
  try {
    const t = await api('/api/team?path=' + encodeURIComponent($('#team').value));
    for (const n of t.pokemon || []) { const s = document.createElement('span'); s.className = 'hmon'; s.title = n; s.appendChild(iconImg(monFromName(n))); cont.appendChild(s); }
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
    </div>`;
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
}
/* ---------------- puntos débiles y ejercicios dirigidos ---------------- */
let FOCUS = null;
try { FOCUS = localStorage.getItem('vgclab.focus') || null; } catch(e){}
/* v54: los puntos débiles, más visual: un anillo por tipo de decisión, de peor a mejor */
const WK_ICO = {protect: '🛡', fakeout: '👏', target: '🎯', mega: '✦', switch: '⇄', speedctrl: '💨', support: '🤝', priority: '⚡', attack: '⚔'};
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
      ${peor ? '<span class="wk-tag">🎯 Punto débil</span>' : ''}
      <svg viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r="${R}" class="bg"/>
        <circle cx="38" cy="38" r="${R}" class="fg" style="stroke:${col};stroke-dasharray:${(L * v / 100).toFixed(1)} ${L.toFixed(1)}"/></svg>
      <span class="wk-n" style="color:${col}">${c.pct === null ? '–' : c.pct}<small>${c.pct === null ? '' : '%'}</small></span>
      <span class="wk-i">${WK_ICO[c.cat] || '•'}</span>
      <b>${esc(c.label)}</b><small>${firme ? `${c.n} situaciones` : c.n ? `pocos datos (${c.n}/${min})` : 'sin datos aún'}</small>${tr}
    </div>`;
  };
  const rec = w.peor ? `<div class="wk-rec">🎯 Donde más fallas: <b>${esc(w.peor.label)}</b> · aciertas el ${w.peor.pct} %${w.peor.rango ? ` (de verdad entre el ${w.peor.rango[0]} y el ${w.peor.rango[1]} %)` : ''}. La sesión de hoy lo entrena.</div>`
    : `<div class="wk-rec">Aún hay pocos datos: con ${min} decisiones de un tipo te diré si es tu punto débil.</div>`;
  return rec + `<div class="wk-grid">${cats.map(anillo).join('')}</div>`;
}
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
          <section class="tile"><h4>Sprites</h4><div class="aj-ops">${op('animados', 'Animados 3D', 'Se mueven · algo pixelados')}${op('home', 'HOME', 'Nítidos · sin animación')}</div></section>
          <section class="tile aj-fondo"><h4>Fondo del combate</h4>
            <button class="fd-act" id="ajFondo"><span class="fd-mini" style="${AJ.fondo && AJ.fondo !== 'vector' ? `background-image:url(${SD}fondos/${AJ.fondo})` : 'background-image:url(/img/fondo-campo.svg)'}"></span>
              <span><b id="ajFondoN">…</b><small>Elegir entre 20 fondos ▸</small></span></button></section>
        </div>
        <section class="tile"><h4>Partida</h4>
          <div class="aj-letra"><span><b>Tamaño de letra</b><small>Toda la app</small></span>
            <div class="seg">${[['1', 'Normal'], ['1.1', 'Grande'], ['1.2', 'Muy grande']].map(([v, t]) => `<button data-letra="${v}" class="${String(AJ.letra || 1) === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
          ${sw(`<input type="checkbox" id="ajAnim"${AJ.animaciones !== false ? ' checked' : ''}>`, 'Animaciones del combate', 'Ataques, golpes y escudos')}
          ${sw(`<input type="checkbox" id="ajReloj2"${AJ.reloj ? ' checked' : ''}>`, 'Reloj de torneo', '45 s por turno · 90 s el team preview')}
          <label class="aj-f"><b>Usuario de Showdown</b><input id="ajUser2" value="${esc((AJ.showdown || []).join(', '))}" placeholder="tu usuario (varios, con comas)"></label>
          <div class="aj-pie"><button class="btn primary" id="ajSave2">Guardar</button><a href="#" id="ajEstado">Estado de la app (técnico) ▸</a></div>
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
      AJ = Object.assign(AJ, await api('/api/ajustes', {showdown: $('#ajUser2').value, reloj: $('#ajReloj2').checked, animaciones: $('#ajAnim').checked}));
      document.body.classList.toggle('sin-anim', AJ.animaciones === false);
      ok('✓ Guardado');
    } catch(e){ ok('⚠ ' + e.message); }
  };
  $('#ajSave2').onclick = guardar;
  for (const b of box.querySelectorAll('[data-letra]')) b.onclick = async () => {
    try { AJ = Object.assign(AJ, await api('/api/ajustes', {letra: +b.dataset.letra})); } catch(e){ return; }
    for (const x of box.querySelectorAll('[data-letra]')) x.classList.toggle('on', x === b);
    aplicarLetra(); ok('✓ Letra: ' + b.textContent.toLowerCase());
  };
  $('#ajAnim').onchange = guardar; $('#ajReloj2').onchange = guardar;
  $('#ajEstado').onclick = ev => { ev.preventDefault(); goNav('estado'); };
  $('#ajFondo').onclick = () => goNav('fondos');
  nombreFondo(AJ.fondo).then(n => { const e = $('#ajFondoN'); if (e) e.textContent = n; });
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
      <div class="pg-h"><div><small>Los oficiales son los de los juegos de 3DS (los usa Showdown); se descargan la primera vez</small><h3>Fondo del combate</h3></div>
        <div class="fd-pie"><span id="fdOk" class="aj-ok"></span><button class="btn" id="fdVolver">◂ Ajustes</button><button class="btn primary" id="fdProbar">Probar en un combate ▸</button></div></div>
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
      <li>A veces la posición es de <b>tu punto débil</b> (🎯) o <b>contra tus amenazas</b> (🛡).</li>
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
      <li><b>Reloj de torneo</b>: 45 s por turno y 90 s en el team preview (se apaga en Ajustes).</li>
      <li><b>Doble pantalla</b> (AYN Thor): el campo arriba y los controles abajo.</li></ul>`},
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
  let L; try { L = await api('/api/logros'); } catch(e){ box.innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; return; }
  if (!$('.nav[data-kind="medallas"].on')) return;
  marcarMedallas(L);
  const med = x => `<div class="med${x.ok ? ' ok' : ''}" tabindex="0" title="${esc(x.titulo)} · ${esc(x.desc)}${x.ok ? ` · conseguida el ${esc(x.fecha || '')}` : ` · llevas ${x.valor} de ${x.umbral}`}">
      <img src="${MED_IMG(x.medalla)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'sinimg'}))">
      ${x.ok ? '' : `<span class="pr"><i style="width:${x.pct}%"></i></span>`}<small>${esc(x.titulo)}</small></div>`;
  box.innerHTML = `
    <div class="pg medallas">
      <div class="pg-h"><div><small>Cada logro es una medalla de gimnasio</small><h3>Medallas <span class="med-tot">${L.hechos} / ${L.total}</span></h3></div>
        <button class="btn" id="medSemana">Resumen de la semana ▸</button></div>
      <div class="med-regs">${L.regiones.map(r => `<section class="tile med-reg"><h4>${esc(r.nombre)} <span>${esc(r.desc)} · ${r.hechos}/${r.total}</span></h4>
        <div class="med-fila">${L.logros.filter(x => x.region === r.id).map(med).join('')}</div></section>`).join('')}</div>
    </div>`;
  $('#medSemana').onclick = () => verSemana(true);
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
  const flecha = (a, b) => a == null || b == null || a === b ? '' : `<em class="${a > b ? 'up' : 'down'}">${a > b ? '▲' : '▼'} ${Math.abs(a - b)}</em>`;
  const dr = S.ratingIni != null && S.ratingFin != null ? S.ratingFin - S.ratingIni : null;
  const m = document.createElement('div'); m.className = 'sem-modal';
  m.innerHTML = `<div class="sem-card" role="dialog" aria-label="Resumen de la semana">
    <button class="sem-x" aria-label="Cerrar">✕</button>
    <small>Tu semana · ${f(S.desde)} – ${f(S.hasta)}</small><h3>${S.ejercicios ? (dr > 0 ? '¡Buena semana!' : 'Resumen de la semana') : 'Semana sin entrenar'}</h3>
    ${S.ejercicios ? `<div class="sem-cifras">
      <div><b>${S.ejercicios}</b><span>ejercicios ${flecha(S.ejercicios, S.antes)}</span></div>
      <div><b>${S.dias}</b><span>${S.dias === 1 ? 'día' : 'días'} entrenando</span></div>
      <div><b>${S.acierto ?? '–'}${S.acierto != null ? ' %' : ''}</b><span>aciertos ${flecha(S.acierto, S.aciertoAntes)}</span></div>
      <div><b class="${dr > 0 ? 'up' : dr < 0 ? 'down' : ''}">${dr == null ? '–' : (dr > 0 ? '+' : '') + dr}</b><span>rating${S.ratingFin ? ` · ${S.ratingFin}` : ''}</span></div></div>
      ${S.mejor ? `<p>💪 Lo mejor: <b>${esc(S.mejor.nombre.toLowerCase())}</b>, ${S.mejor.pct} % de aciertos${S.mejor.antes != null ? ` (antes ${S.mejor.antes} %)` : ''}.</p>` : ''}
      ${S.peor ? `<p>🎯 A mejorar: <b>${esc(S.peor.nombre.toLowerCase())}</b>, ${S.peor.pct} % de aciertos. Esta semana la sesión te pondrá más de eso.</p>` : ''}
      ${S.medallas.length ? `<div class="sem-med">${S.medallas.map(x => `<span><img src="${MED_IMG(x.medalla)}" alt="" onerror="this.remove()">${esc(x.titulo)}</span>`).join('')}</div>` : ''}`
      : '<p>La semana pasada no hiciste ejercicios. Una sesión corta al día rinde más que una larga de vez en cuando.</p>'}
    <div class="sem-pie"><button class="btn primary">Vamos ▸</button></div></div>`;
  const cerrar = () => m.remove();
  m.onclick = e => { if (e.target === m) cerrar(); };
  m.querySelector('.sem-x').onclick = cerrar; m.querySelector('.sem-pie .btn').onclick = cerrar;
  addEventListener('keydown', function esc_(e){ if (e.key === 'Escape') { cerrar(); removeEventListener('keydown', esc_); } });
  document.body.appendChild(m);
}
