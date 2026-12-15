/* RooBot · ficha del equipo y hoja para el torneo. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- Mi equipo: portadas de tus equipos, ficha del equipo y hoja para el torneo ---------------- */
let PLAN = null, PLANPOLL = null, NOTESAVE = null, PLAN_VISTA = 'portadas';
function showPlanMode(on){
  $('#planCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard']) $(id).style.display = 'none';
}
/* v71: al entrar, las portadas de tus equipos; al elegir uno, su ficha */
async function enterPlan(vista){
  clearTimeout(RPPOLL); clearTimeout(PLANPOLL); showPlanMode(true);
  setStatus('');
  PLAN_VISTA = vista || 'portadas';
  $('#plan').classList.toggle('vista-portadas', PLAN_VISTA !== 'ficha');
  $('#newBtn').textContent = PLAN_VISTA === 'portadas' ? 'Ver la ficha' : 'Mis equipos';
  if (PLAN_VISTA === 'portadas') return drawPortadas();
  if (PLAN_VISTA === 'anadir') return drawAnadir();
  drawPlayerForm();
  if (PLAN && PLAN.team === $('#team').value) drawPlan(PLAN);
  else startPlan(false, true);
}
/* ---------------- portadas (v71) ---------------- */
const colorTipo = t => TYPE_COLORS[t] || '#7a8bb5';
async function drawPortadas(){
  const b = $('#planBody');
  b.innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Cargando tus equipos…</div>';
  let D; try { D = await api('/api/portadas'); } catch(e){ b.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  if (PLAN_VISTA !== 'portadas') return;
  const actual = $('#team').value, pred = AJ.equipoPred || '';
  b.innerHTML = `<div class="eq-intro"><h3>Tus equipos</h3><span class="muted">Pulsa uno para ver su ficha y entrenar con él · ☆ lo deja como predeterminado (el que sale al abrir la app)</span></div>
    <div class="eq-gal">${D.equipos.map((t, i) => {
      const p = t.portada.length ? t.portada : t.cards.slice(0, 2);
      const t1 = (p[0] && p[0].types[0]) || 'Normal', t2 = (p[1] && p[1].types[0]) || (p[0] && p[0].types[1]) || t1;
      const es = t.path === pred;
      return `<div class="eq-cov${t.path === actual ? ' on' : ''}${es ? ' pred' : ''}" data-i="${i}" role="button" tabindex="0" style="--c1:${colorTipo(t1)};--c2:${colorTipo(t2)}">
        <span class="eq-wm w1" style="--tc:${colorTipo(t1)}">${typeIcon(t1)}</span><span class="eq-wm w2" style="--tc:${colorTipo(t2)}">${typeIcon(t2)}</span>
        <div class="eq-art"><span class="eq-suelo"></span>${p.map((m, k) => `<span class="eq-sp s${k}" data-i="${i}" data-k="${k}"></span>`).join('')}</div>
        <div class="eq-chips">${es ? '<span class="eq-cur pred">★ Predeterminado</span>' : ''}${t.path === actual ? '<span class="eq-cur">Entrenas con este</span>' : ''}</div>
        <div class="eq-acc"><button class="eq-btn eq-star${es ? ' on' : ''}" data-pred="${i}" title="${es ? 'Es tu equipo predeterminado' : 'Dejar como predeterminado'}" aria-pressed="${es}">${es ? '★' : '☆'}</button>
          <button class="eq-btn eq-del" data-del="${i}" title="Quitar este equipo">${ic('papelera')}</button></div>
        <div class="eq-lab"><span class="eq-par">${p.map(m => pkIcon(m.name)).join('')}</span><b>${esc(t.name)}</b>
          <span class="eq-seis">${t.cards.map(c => pkIcon(c.name)).join('')}</span></div>
        <div class="eq-conf" hidden><p>¿Quitar <b>${esc(t.name)}</b>? Se mueve a <code>_a_borrar</code>, con su ficha y tus notas.</p>
          <div class="row"><button class="btn bad" data-si="${i}">Quitar</button><button class="btn" data-no="${i}">Cancelar</button></div></div>
      </div>`;
    }).join('')}
    <div class="eq-cov eq-add" role="button" tabindex="0"><span class="eq-mas">＋</span><b>Añadir equipo</b><small>Por enlace de pokepast.es o texto de Showdown</small></div></div>`;
  b.querySelectorAll('.eq-sp').forEach(el => {
    const t = D.equipos[+el.dataset.i], p = t.portada.length ? t.portada : t.cards.slice(0, 2), m = p[+el.dataset.k];
    el.appendChild(homeImg(m, false, () => spriteAnimado(m)));
  });
  const abrir = t => {
    $('#team').value = t.path;
    try { localStorage.setItem('vgclab.team', t.path); } catch(e){}
    api('/api/preparar', {team: t.path, kinds: ['mixto']}).catch(() => {});
    if (!PLAN || PLAN.team !== t.path) PLAN = null;
    enterPlan('ficha');
  };
  for (const el of b.querySelectorAll('.eq-cov[data-i]')) {
    const t = D.equipos[+el.dataset.i];
    el.onclick = e => { if (e.target.closest('.eq-acc, .eq-conf')) return; abrir(t); };
    el.onkeydown = e => { if (e.key === 'Enter' && e.target === el) abrir(t); };
  }
  for (const x of b.querySelectorAll('[data-pred]')) x.onclick = async e => {
    e.stopPropagation();
    const t = D.equipos[+x.dataset.pred], nuevo = AJ.equipoPred === t.path ? '' : t.path;   // otra vez: deja de serlo
    try {
      AJ = Object.assign(AJ, await api('/api/ajustes', {equipoPred: nuevo}));
      if (nuevo) { $('#team').value = nuevo; try { localStorage.setItem('vgclab.team', nuevo); } catch(e){} }
      setStatus(nuevo ? `<b>${esc(t.name)}</b> es tu equipo predeterminado: saldrá al abrir la app.` : 'Sin equipo predeterminado: al abrir la app sale el último que usaste.');
      drawPortadas();
    } catch(err){ setStatus(ic('alerta') + ' ' + esc(err.message)); }
  };
  for (const x of b.querySelectorAll('[data-del]')) x.onclick = e => {
    e.stopPropagation(); const cov = x.closest('.eq-cov');
    cov.classList.add('confirma'); cov.querySelector('.eq-conf').hidden = false;
  };
  for (const x of b.querySelectorAll('[data-no]')) x.onclick = e => {
    e.stopPropagation(); const cov = x.closest('.eq-cov');
    cov.classList.remove('confirma'); cov.querySelector('.eq-conf').hidden = true;
  };
  for (const x of b.querySelectorAll('[data-si]')) x.onclick = async e => {
    e.stopPropagation(); x.disabled = true;
    const t = D.equipos[+x.dataset.si];
    try {
      const r = await api('/api/team/delete', {path: t.path});
      if (AJ.equipoPred === t.path) AJ.equipoPred = '';
      const {teams} = await api('/api/teams');
      fillTeams(teams);
      if ($('#team').value === t.path || !teams.some(z => z.path === $('#team').value)) {
        const otro = teams.find(z => z.path === AJ.equipoPred) || teams.find(z => z.grupo === 'mios') || teams[0];
        if (otro) { $('#team').value = otro.path; try { localStorage.setItem('vgclab.team', otro.path); } catch(e){} }
      }
      if (PLAN && PLAN.team === t.path) PLAN = null;
      setStatus(`Equipo quitado: <b>${esc(r.nombre)}</b>. Está en <code>${esc(r.movido)}</code> por si lo quieres recuperar.`);
      drawPortadas();
    } catch(err){ x.disabled = false; setStatus(ic('alerta') + ' ' + esc(err.message)); }
  };
  const add = b.querySelector('.eq-add');
  add.onclick = add.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; enterPlan('anadir'); };
  requestAnimationFrame(() => encajar(b.querySelector('.eq-gal'), 160));
}
/* ---------------- añadir equipo (v71): pegar uno o elegir entre los descargados, agrupados por su pareja de Megas ---------------- */
let EQ_META = null;
async function drawAnadir(){
  const b = $('#planBody');
  b.innerHTML = `<div class="eq-intro"><h3>Añadir equipo</h3><span class="muted">Pega el tuyo o parte de uno de los equipos descargados de la regulación.</span></div>
    <div class="an-g"><div class="an-paste"><h4>Pegar un equipo</h4><div class="eqadd" id="anPaste"></div></div>
      <div class="an-meta"><h4>De los equipos descargados <small id="anN"></small></h4>
        <span class="cs-q an-q">${ic('lupa')}<input id="anQ" placeholder="Filtrar por Pokémon (p. ej. Incineroar, Garchomp)" autocomplete="off"></span>
        <div class="an-list" id="anList"><div class="empty"><span class="spin" style="display:inline-block"></span> Leyendo los equipos…</div></div></div></div>`;
  addTeamForm($('#anPaste'));
  $('#eqCancel').onclick = () => enterPlan('portadas');
  try { if (!EQ_META) EQ_META = await api('/api/equipos_meta'); }
  catch(e){ $('#anList').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  if (PLAN_VISTA !== 'anadir') return;
  $('#anN').textContent = `${EQ_META.total} equipos · ${EQ_META.grupos.length} parejas`;
  const abiertos = new Set();
  const pinta = () => {
    const qs = $('#anQ').value.split(/[,+]/).map(x => toID(x)).filter(Boolean);
    const vale = e => qs.every(q => e.pokemon.some(p => toID(p).includes(q)) || toID(e.name).includes(q));
    const gs = EQ_META.grupos.map(g => Object.assign({}, g, {eq: g.equipos.filter(vale)})).filter(g => g.eq.length);
    $('#anList').innerHTML = gs.length ? gs.map(g => {
      const abierto = abiertos.has(g.nombre) || (qs.length && gs.length <= 3);
      const nombres = g.nombre.split(/\s*\+\s*/);
      return `<div class="an-gr${abierto ? ' on' : ''}"><button class="an-h" data-g="${esc(g.nombre)}"><span class="an-par">${nombres.map(n => pkIcon(n)).join('')}</span>
          <b>${esc(g.nombre)}</b><span class="an-n">${g.eq.length} ${g.eq.length === 1 ? 'equipo' : 'equipos'}</span><span class="an-fl">${abierto ? '▾' : '▸'}</span></button>
        ${abierto ? `<div class="an-eqs">${g.eq.map(e => `<div class="an-eq"><span class="an-seis">${e.pokemon.map(n => pkIcon(n)).join('')}</span>
          <small title="${esc(e.info)}">${esc(e.info || (e.grupo === 'torneo' ? 'Torneo / ladder' : 'Equipo descargado'))}</small>
          <button class="btn" data-add="${esc(e.path)}">＋ Añadir</button></div>`).join('')}</div>` : ''}</div>`;
    }).join('') : '<p class="muted">Ningún equipo descargado con esos Pokémon.</p>';
    for (const h of $('#anList').querySelectorAll('[data-g]')) h.onclick = () => { const k = h.dataset.g; abiertos.has(k) ? abiertos.delete(k) : abiertos.add(k); pinta(); };
    for (const x of $('#anList').querySelectorAll('[data-add]')) x.onclick = async () => {
      x.disabled = true; x.textContent = 'Añadiendo…';
      try {
        const r = await api('/api/team/add_meta', {path: x.dataset.add});
        fillTeams((await api('/api/teams')).teams);
        $('#team').value = r.path; try { localStorage.setItem('vgclab.team', r.path); } catch(e){}
        setStatus(`Equipo añadido: <b>${esc(r.name)}</b>. Cámbialo a tu gusto en Showdown y vuelve a pegarlo cuando quieras.`);
        PLAN = null; enterPlan('ficha');
      } catch(err){ x.disabled = false; x.textContent = '＋ Añadir'; setStatus(ic('alerta') + ' ' + esc(err.message)); }
    };
    requestAnimationFrame(() => encajar($('#anList'), 90));
  };
  $('#anQ').oninput = pinta;
  pinta();
}
async function startPlan(refresh, onlyCached){
  clearTimeout(PLANPOLL);
  const team = $('#team').value;
  $('#planBody').innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Preparando la ficha…</div>';
  try {
    const r = await api('/api/ficha/start', {team, refresh: !!refresh});
    if (r.ready) { PLAN = r.ficha; drawPlan(PLAN); return; }
    const poll = async () => {
      if (PLAN_VISTA !== 'ficha') return;
      try {
        const p = await api('/api/ficha/progress?id=' + r.id);
        if (p.ready) { PLAN = p.ficha; drawPlan(PLAN); setStatus('Ficha lista.'); return; }
        $('#planBody').innerHTML = `<div class="empty">Midiendo tu equipo contra ${PLAN_N} equipos del metajuego… ${Math.round(100 * p.done / (p.total || 1))} %<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div></div>`;
        PLANPOLL = setTimeout(poll, 1200);
      } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
    };
    poll();
  } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}
const PLAN_N = 12;
const dmgTxt = p => p >= 100 ? 'KO' : `${p} %`;
const NAT_ES = {atk: 'Atq', def: 'Def', spa: 'AtE', spd: 'DfE', spe: 'Vel'};
/* v55: la ficha, más visual y por pestañas (cabe sin bajar) */
let PLAN_TAB = 'equipo', PLAN_VEL = null;
const PV = {todos: false, twMio: false, twRival: false, tr: false, q: ''};
const bimg = (n, cls) => `<span class="bimg${cls ? ' ' + cls : ''}" data-mon="${esc(n)}"></span>`;
const nombresPar = t => String(t || '').split(/\s*(?:\+| y |,)\s*/).filter(Boolean);
const listaMons = L => L.map(n => `<span class="pl-mon">${pkIcon(n)}${esc(n)}</span>`).join('');
function leadsHTML(f){
  if (!f.leads.length) return '<p class="muted">Sin datos.</p>';
  return `<div class="pl-leads3">${f.leads.map((l, i) => {
    const pct = Math.round(100 * l.buenos / (l.total || 1));
    return `<div class="pl-ld3${i === 0 ? ' top' : ''}">
      <div class="pl-ld3-h"><span class="pl-rk">${i === 0 ? 'Mejor lead' : 'Opción ' + (i + 1)}</span>
        <span class="pl-ld3-par">${nombresPar(l.label).map(n => `${bimg(n, 'sm')}<b>${esc(n)}</b>`).join('<span class="pl-mas">+</span>')}</span></div>
      <div class="pl-ld3-n"><div class="pl-bar"><i style="width:${pct}%"></i></div><small><b>${l.buenos} de ${l.total}</b> equipos: buen turno 1 · atrás ${listaMons(nombresPar(l.back))}</small></div>
      ${(l.porQue || []).length ? `<p class="pl-pq">${l.porQue.map(x => esc(x)).join(' ')}</p>` : ''}
      ${l.bien && l.bien.length ? `<p class="pl-cn ok"><span>Bueno contra</span><span class="pl-ics">${l.bien.map(n => pkIcon(n)).join('')}</span></p>` : ''}
      ${l.mal && l.mal.length ? `<p class="pl-cn mal"><span>Flojea contra</span><span class="pl-ics">${l.mal.map(n => pkIcon(n)).join('')}</span></p>` : ''}
    </div>`;
  }).join('')}</div>`;
}
/* v71: KO = KO seguro (con cualquier reparto y tirada); KO? = puede serlo; si no, lo máximo que quita */
const amCelda = (p, mv, quien, i, extra = '', ko = null, mn = null, mx = null) => {
  if (p == null) return '<td class="am-c">–</td>';
  const k = ko || (p >= 100 ? 'posible' : 'no');
  const txt = k === 'seguro' ? 'KO' : k === 'posible' ? 'KO?' : p + '%';
  const cls = k === 'seguro' ? 'ko' : k === 'posible' ? 'ko2' : p >= 50 ? 'fu' : 'ag';
  const rango = mn != null ? `${mn}–${mx != null ? mx : p} %` : `hasta ${p} %`;
  // v71: bajo los KO, el ataque con el que te lo hace y cuánto quita (de 0 a 32 SP y toda la tirada)
  const mov = (k === 'seguro' || k === 'posible') && mv ? `<small class="am-mv">${esc(mv)}</small>${mn != null ? `<small class="am-rg">${rango}</small>` : ''}` : '';
  return `<td class="am-c ${cls}" data-i="${i}" data-mv="${esc(mv || '')}"${extra} title="${esc((mv ? mv + ' → ' : '') + quien + ': ' + rango)}">${txt}${mov}</td>`;
};
function amFila(a, mios, buscado){
  const d6 = a.dmg6 || mios.map(n => n === a.target ? a.dmg : null);
  // v75: si el Pokémon se juega de varias maneras, sale su set más peligroso para tu equipo y se dice cuál
  const sub = [a.meta ? `${a.meta} % de los equipos` : '', a.variante ? `con ${esc(a.variante)}` : ''].filter(Boolean).join(' · ');
  return `<tr data-foe="${esc(a.foe)}" data-var="${esc(a.variante || '')}"${buscado ? ' class="am-busc"' : ''}><th class="am-foe">${pkIcon(a.foe)}<span><b>${esc(a.foe)}</b>${sub ? `<small>${sub}</small>` : ''}</span></th>
    ${d6.map((p, i) => amCelda(p, (a.mov6 || [])[i], mios[i], i, a.acc6 && a.acc6[i] != null ? ` data-acc="${a.acc6[i]}"` : '', (a.ko6 || [])[i], (a.min6 || [])[i], (a.max6 || [])[i])).join('')}
    <td class="am-r">${pkIcon(a.answer.mon)}<span><b>${esc(a.answer.mon)}</b>${a.answer.move ? `<small>${esc(a.answer.move)} · <em class="${a.answer.pct >= 100 ? 'ko' : ''}">${dmgTxt(a.answer.pct)}</em></small>` : ''}</span></td></tr>`;
}
function amenazasHTML(f){
  const mios = f.cards.map(c => c.name);
  return `<p class="pl-nota am-nota"><span class="am-largo">Cuánto quita cada amenaza (con su set más peligroso de los que más se usan) a cada uno de los tuyos con su mejor ataque: </span><span class="am-ley ko">KO</span> seguro <span class="am-ley ko2">KO?</span> según su reparto o la tirada <span class="am-ley fu">más de la mitad</span> <span class="am-ley ag">aguanta</span><span class="am-largo">. Pulsa una casilla para ver por qué.</span></p>
    <div class="am-wrap"><table class="am-t"><thead><tr><th>Amenaza</th>${mios.map(n => `<th title="${esc(n)}">${pkIcon(n)}<small>${esc(n.replace(/-Mega.*$/, ''))}</small></th>`).join('')}<th>Tu respuesta</th></tr></thead>
    <tbody>${f.amenazas.length ? f.amenazas.map(a => amFila(a, mios)).join('') : `<tr><td colspan="${mios.length + 2}" class="muted">Ningún Pokémon frecuente amenaza a varios de los tuyos a la vez.</td></tr>`}</tbody></table></div>
    <p class="am-det" id="amDet" hidden></p>
    <div class="am-busca"><span class="cs-q">${ic('lupa')}<input id="amQ" list="amMeta" placeholder="Buscar un Pokémon concreto…" autocomplete="off"></span>
      <button class="btn" id="amGo">Ver qué le hace a mi equipo</button><datalist id="amMeta"></datalist><span class="muted" id="amMsg"></span></div>`;
}
let META_ESP = null;
function wireAmenazas(f){
  const sec = $('#planBody .pl-p[data-p="amenazas"]'); if (!sec) return;
  const mios = f.cards.map(c => c.name);
  const det = sec.querySelector('#amDet');
  sec.querySelector('.am-t').onclick = async e => {
    const td = e.target.closest('td.am-c[data-i]'); if (!td) return;
    for (const x of sec.querySelectorAll('.am-c.sel')) x.classList.remove('sel');
    td.classList.add('sel');
    const foe = td.closest('tr').dataset.foe, variante = td.closest('tr').dataset.var || '', i = +td.dataset.i, mv = td.dataset.mv, txt = td.firstChild.textContent;
    const base = `<b>${esc(foe)}</b>${mv ? ` con <b>${esc(mv)}</b>` : ''} a tu <b>${esc(mios[i])}</b>: ${txt === 'KO' ? '<b class="ko">KO de un golpe</b>' : txt === 'KO?' ? '<b class="ko">puede ser KO</b>' : `le quita hasta el <b>${esc(txt)}</b>`}`;
    det.hidden = false; det.innerHTML = base + ' <span class="spin" style="display:inline-block"></span>';
    try {
      const r = await api('/api/consulta/calc', {team: f.team, atk: {lado: 'meta', especie: foe.replace(/-Mega(-[XYZ])?$/, ''), item: variante || undefined}, def: {lado: 'mio', i}, atkMega: true, defMega: true, clima: 'auto'});
      const m = (r.moves || []).find(x => x.name === mv) || (r.moves || []).filter(x => x.max != null).sort((a, b) => b.max - a.max)[0];
      if (!m) { det.innerHTML = base + '.'; return; }
      const ko = {seguro: 'KO seguro', posible: 'puede ser KO (según sus SP o la tirada)', no: 'no le deja KO'}[m.ko1] || '';
      const tipo = TYPE_ES && TYPE_ES[m.type] ? TYPE_ES[m.type] : m.type;
      det.innerHTML = `<b>${esc(foe)}</b> con <b>${esc(m.name)}</b> (${esc(tipo)}, potencia ${m.bp}) a tu <b>${esc(mios[i])}</b>: le quita del <b>${String(m.min).replace('.', ',')} al ${String(m.max).replace('.', ',')} %</b> ${variante ? `con ${esc(variante)}` : 'con su set más usado'} y de 0 a 32 SP → ${ko}.` +
        (m.acc && m.acc < 100 ? ` <span class="am-ojo">Ojo: acierta ${m.acc} de cada 100.</span>` : '') +
        (m.spread ? ' Pega a los dos (×0,75 con dos objetivos).' : '');
    } catch(err){ det.innerHTML = base + '.'; }
  };
  const inp = sec.querySelector('#amQ'), msg = sec.querySelector('#amMsg');
  (META_ESP ? Promise.resolve(META_ESP) : api('/api/meta_especies').then(r => (META_ESP = r.especies))).then(L => {
    sec.querySelector('#amMeta').innerHTML = L.map(x => `<option value="${esc(x.base)}">${x.pct} % de los equipos</option>`).join('');
  }).catch(() => {});
  const buscar = async () => {
    const q = inp.value.trim(); if (!q) return;
    msg.innerHTML = '<span class="spin" style="display:inline-block"></span> Calculando…';
    try {
      const a = await api('/api/ficha/amenaza?team=' + encodeURIComponent(f.team) + '&especie=' + encodeURIComponent(q));
      const tb = sec.querySelector('.am-t tbody'), viejo = tb.querySelector(`tr[data-foe="${CSS.escape(a.foe)}"]`);
      const tmp = document.createElement('tbody'); tmp.innerHTML = amFila(a, mios, true);
      const fila = tmp.firstElementChild;
      if (viejo) viejo.replaceWith(fila); else tb.prepend(fila);
      msg.textContent = `${a.foe}: le pega fuerte a ${a.hits} de tus 6.`;
      fila.scrollIntoView({block: 'nearest'});
    } catch(err){ msg.textContent = err.message; }
  };
  sec.querySelector('#amGo').onclick = buscar;
  inp.onkeydown = e => { if (e.key === 'Enter') buscar(); };
  inp.onchange = () => { if (META_ESP && META_ESP.some(x => x.base === inp.value.trim())) buscar(); };
}
async function velocidadesFicha(f){
  const sec = $('#planBody .pl-p[data-p="velocidades"]'); if (!sec) return;
  if (!PLAN_VEL || PLAN_VEL.team !== f.team) {
    sec.innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Leyendo las velocidades del meta…</div>';
    try { PLAN_VEL = Object.assign(await api('/api/consulta/velocidades?team=' + encodeURIComponent(f.team)), {team: f.team}); }
    catch(e){ sec.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  }
  const s2 = $('#planBody .pl-p[data-p="velocidades"]'); if (!s2) return;
  dibujaVel(s2, PLAN_VEL, PV, 'pv');
}
function drawPlan(f){
  const b = $('#planBody'); b.innerHTML = '';
  const tabs = [['equipo', 'Equipo'], ['leads', 'Leads'], ['amenazas', 'Cuidado con'], ['velocidades', 'Velocidades'], ['notas', 'Mis notas']];
  let h = `<div class="pl-head"><div class="pl-tit"><h3>${esc(f.teamName)}</h3><span class="muted">medida contra ${f.rivales} equipos del metajuego · ${esc(f.fecha)}</span></div>
    <div class="pl-strip">${f.cards.map(c => pkIcon(c.name)).join('')}</div></div>
    <div class="seg pl-tabs noprint">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${PLAN_TAB === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  // el equipo
  h += `<section class="pl-p" data-p="equipo"><div class="pl-copia"><button class="btn" id="plCopia" title="Copia el equipo en el formato de Showdown (Importar/Exportar)">${ic('copiar')} Copiar para Showdown</button><button class="btn" id="plSP" title="Propone los SP que cumplen más objetivos contra los Pokémon más usados">${ic('barras')} Ajustar SP al meta</button><span class="muted" id="plCopiaMsg"></span></div><div class="pl-cards2">${f.cards.map((c, i) => `<div class="pl-c2" style="--tc:${TYPE_COLORS[(c.types || [])[0]] || '#7a8bb5'}">
      <div class="pl-c2-sp" data-i="${i}"></div>
      <div class="pl-c2-tx"><b>${esc(c.name)}</b><div class="pl-ty">${(c.types || []).map(tipoPill).join('')}</div>
        <span class="pl-it">${itemIco(c.itemNum)}${esc(c.item || 'Sin objeto')}</span><small>${esc(c.ability)} · ${esc(c.nature || '')}${c.natureUp ? ` <em>+${NAT_ES[c.natureUp]} −${NAT_ES[c.natureDown]}</em>` : ''}</small></div>
      <div class="pl-mv2">${c.moves.map(m => `<span style="--tc:${TYPE_COLORS[m.type] || '#999'}"><i class="tyi">${typeIcon(m.type)}${typeImg(m.type)}</i>${esc(m.name)}</span>`).join('')}</div>
      ${statsCampeon(c, true, true)}</div>`).join('')}</div></section>`;
  h += `<section class="pl-p" data-p="leads">${leadsHTML(f)}</section>`;
  h += `<section class="pl-p" data-p="amenazas">${amenazasHTML(f)}</section>`;
  h += `<section class="pl-p pl-vel" data-p="velocidades"></section>`;
  h += `<section class="pl-p" data-p="notas"><textarea id="planNotes" placeholder="Tu plan con tus palabras: qué vigilar, qué hacer el turno 1, cómo cerrar…">${esc(f.notes || '')}</textarea><div class="muted noprint" id="notesState" style="font-size:11.5px;margin-top:4px"></div></section>`;
  b.innerHTML = h;
  b.dataset.tab = PLAN_TAB;
  const ajusta = () => requestAnimationFrame(() => {
    const sec = b.querySelector(`.pl-p[data-p="${PLAN_TAB}"]`);
    if (PLAN_TAB === 'velocidades') { const l = sec && sec.querySelector('.cs-vel'); if (l) encajar(l, 120); }
    else encajar(sec, 90);
  });
  const abre = () => { if (PLAN_TAB === 'velocidades') velocidadesFicha(f).then(ajusta); else ajusta(); };
  for (const t of b.querySelectorAll('[data-tab]')) t.onclick = () => { PLAN_TAB = t.dataset.tab; b.dataset.tab = PLAN_TAB; for (const x of b.querySelectorAll('[data-tab]')) x.classList.toggle('on', x === t); abre(); };
  abre(); setTimeout(ajusta, 600);
  wireAmenazas(f);
  $('#plSP').onclick = () => abrirSP({path: f.team});
  $('#plCopia').onclick = async () => {
    const msg = $('#plCopiaMsg');
    try {
      const {texto} = await api('/api/team/texto?path=' + encodeURIComponent(f.team));
      let ok = false;
      try { await navigator.clipboard.writeText(texto); ok = true; } catch(e){}
      if (!ok) { const ta = document.createElement('textarea'); ta.value = texto; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch(e){} ta.remove(); }
      msg.textContent = ok ? 'Copiado ✓ · en Showdown: Teambuilder → Import from text' : 'No pude copiarlo: tu navegador no lo permite';
    } catch(e){ msg.textContent = e.message; }
  };
  b.querySelectorAll('.pl-c2-sp').forEach(el => el.appendChild(homeImg(f.cards[+el.dataset.i], false, () => spriteAnimado(f.cards[+el.dataset.i]))));
  b.querySelectorAll('.bimg[data-mon]').forEach(el => { const m = monFromName(el.dataset.mon); el.appendChild(homeImg(m, false, () => spriteAnimado(m))); });
  $('#planNotes').oninput = () => {
    clearTimeout(NOTESAVE); $('#notesState').textContent = 'Guardando…';
    NOTESAVE = setTimeout(async () => {
      try { await api('/api/ficha/notes', {key: f.key, notes: $('#planNotes').value}); f.notes = $('#planNotes').value; $('#notesState').textContent = 'Guardado ✓'; }
      catch(e){ $('#notesState').textContent = 'Error: ' + e.message; }
    }, 700);
  };
}
/* ---------------- perfiles para la hoja del torneo (v71): varios, con nombre, guardados en la app (y sincronizados) ---------------- */
const PLAYER_FIELDS = [['name', 'Nombre y apellidos'], ['trainer', 'Nombre en el juego'], ['teamname', 'Nº / nombre del equipo en el juego'],
  ['switch', 'Nombre del perfil de Switch'], ['pid', 'Player ID'], ['dob', 'Fecha de nacimiento (dd/mm/aaaa)'], ['support', 'Support ID']];
let JUG = null, JUGSAVE = null;
const nuevoId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function cargaJugadores(){
  if (JUG) return JUG;
  try { JUG = await api('/api/jugadores'); } catch(e){ JUG = {perfiles: [], activo: null}; }
  if (!JUG.perfiles.length) {
    // los datos de antes (guardados sólo en este navegador) pasan a un perfil
    let viejo = {}; try { viejo = JSON.parse(localStorage.getItem('vgclab.jugador') || '{}'); } catch(e){}
    const p = Object.assign({id: nuevoId(), t: Date.now() / 1000, nombre: 'Mis datos'}, viejo);
    JUG = {perfiles: [p], activo: p.id};
    if (Object.keys(viejo).length) guardaJugadores(true);
  }
  return JUG;
}
function guardaJugadores(ya){
  clearTimeout(JUGSAVE);
  const go = async () => { try { const r = await api('/api/jugadores', JUG); JUG.activo = r.activo; const st = $('#plState'); if (st) st.textContent = 'Guardado ✓'; } catch(e){ const st = $('#plState'); if (st) st.textContent = 'Error: ' + e.message; } };
  if (ya) return go();
  const st = $('#plState'); if (st) st.textContent = 'Guardando…';
  JUGSAVE = setTimeout(go, 600);
}
const perfilActivo = () => JUG && (JUG.perfiles.find(p => p.id === JUG.activo) || JUG.perfiles[0]);
function playerData(){ return perfilActivo() || {}; }
async function drawPlayerForm(){
  await cargaJugadores();
  const box = $('#planPlayer'), d = perfilActivo();
  box.innerHTML = `<button class="pl-sum" aria-expanded="${box.classList.contains('open')}">Datos para la hoja del torneo · <b>${esc(d.nombre || 'Sin nombre')}</b></button>
    <div class="pl-pop"><div class="pl-perf"><label>Perfil<select id="plSel">${JUG.perfiles.map(p => `<option value="${esc(p.id)}"${p.id === d.id ? ' selected' : ''}>${esc(p.nombre || 'Sin nombre')}</option>`).join('')}</select></label>
      <label>Nombre del perfil<input id="plNom" value="${esc(d.nombre || '')}" maxlength="60" placeholder="p. ej. Yo · Masters"></label>
      <button class="btn" id="plNuevo">＋ Nuevo</button><button class="btn" id="plDup" title="Copia este perfil">Duplicar</button>
      ${JUG.perfiles.length > 1 ? '<button class="btn ghost" id="plQuita">Quitar</button>' : ''}<span class="muted" id="plState"></span></div>
    <div class="pl-form">` +
    PLAYER_FIELDS.map(([k, l]) => `<label>${l}<input data-k="${k}" value="${esc(d[k] || '')}"></label>`).join('') +
    `<label>División<select data-k="div">${['Masters', 'Seniors', 'Juniors'].map(x => `<option${(d.div || 'Masters') === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div></div>`;
  // v71: se abre encima de la ficha (no la empuja) y cabe en la pantalla (si no cabe, se desplaza dentro)
  const cabe = () => { const pop = box.querySelector('.pl-pop'); if (!pop || !box.classList.contains('open')) return;
    const z = typeof ZOOM === 'function' ? ZOOM() : 1;
    pop.style.maxHeight = Math.max(160, innerHeight / z - pop.getBoundingClientRect().top / z - 14) + 'px'; };
  const sum = box.querySelector('.pl-sum');
  sum.onclick = () => { box.classList.toggle('open'); sum.setAttribute('aria-expanded', box.classList.contains('open')); requestAnimationFrame(cabe); };
  if (!box.dataset.fuera) {
    box.dataset.fuera = '1';
    document.addEventListener('mousedown', e => { if (box.classList.contains('open') && !box.contains(e.target)) box.classList.remove('open'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') box.classList.remove('open'); });
  }
  requestAnimationFrame(cabe);
  const cambia = () => { const p = perfilActivo(); p.t = Date.now() / 1000; guardaJugadores(); };
  for (const el of box.querySelectorAll('[data-k]')) el.oninput = el.onchange = () => { perfilActivo()[el.dataset.k] = el.value; cambia(); };
  $('#plNom').oninput = () => { perfilActivo().nombre = $('#plNom').value; cambia();
    const o = $('#plSel').selectedOptions[0]; if (o) o.textContent = $('#plNom').value || 'Sin nombre';
    box.querySelector('.pl-sum b').textContent = $('#plNom').value || 'Sin nombre'; };
  $('#plSel').onchange = () => { JUG.activo = $('#plSel').value; guardaJugadores(true); drawPlayerForm(); };
  $('#plNuevo').onclick = () => { const p = {id: nuevoId(), t: Date.now() / 1000, nombre: 'Perfil ' + (JUG.perfiles.length + 1), div: 'Masters'};
    JUG.perfiles.push(p); JUG.activo = p.id; guardaJugadores(true); drawPlayerForm(); };
  $('#plDup').onclick = () => { const p = Object.assign({}, perfilActivo(), {id: nuevoId(), t: Date.now() / 1000});
    p.nombre = (p.nombre || 'Perfil') + ' (copia)'; JUG.perfiles.push(p); JUG.activo = p.id; guardaJugadores(true); drawPlayerForm(); };
  const q = $('#plQuita');
  if (q) q.onclick = () => {
    if (q.dataset.ok !== '1') { q.dataset.ok = '1'; q.textContent = '¿Quitar este perfil? Pulsa otra vez'; q.classList.add('bad'); return; }
    JUG.perfiles = JUG.perfiles.filter(p => p.id !== JUG.activo); JUG.activo = JUG.perfiles[0].id; guardaJugadores(true); drawPlayerForm();
  };
}
function loadScript(src){ return new Promise((ok, ko) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
/* rellena la plantilla oficial (Play! Pokémon) con el equipo: página 1 para el staff (con stats), página 2 para los rivales */
async function teamListPDF(){
  setStatus('Preparando la hoja del equipo…', true);
  try {
    await loadScript('/vendor/pdf-lib.min.js');
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib;
    const [tpl, sheet] = await Promise.all([fetch('/plantillas/team-list.pdf').then(r => r.arrayBuffer()), api('/api/teamsheet?path=' + encodeURIComponent($('#team').value))]);
    const doc = await PDFDocument.load(tpl), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
    await cargaJugadores();
    const P = playerData(), ink = rgb(0.05, 0.12, 0.45);
    const fit = (t, size, max, f) => { t = String(t || ''); while (t && f.widthOfTextAtSize(t, size) > max) { if (size > 7) size -= 0.5; else t = t.slice(0, -1); } return [t, size]; };
    const put = (pg, t, x, top, max = 150, size = 11, f = font) => { const [tt, sz] = fit(t, size, max, f); if (tt) pg.drawText(tt, {x, y: 792 - top, size: sz, font: f, color: ink}); };
    const [dd, mm, yy] = (P.dob || '').split(/[\/\-.]/);
    const pages = doc.getPages();
    pages.forEach((pg, k) => {
      const dy = k === 0 ? 0 : -1.8;              // la página 2 está ~2 pt más arriba
      put(pg, P.name, 145, 87 + dy, 220); put(pg, P.trainer, 145, 109 + dy, 220); put(pg, P.teamname || sheet.name, 145, 129 + dy, 220); put(pg, P.switch, 145, 153 + dy, 220);
      const div = {Juniors: 478.5, Seniors: 532.5, Masters: 582}[P.div || 'Masters'];
      pg.drawText('X', {x: div - 5, y: 792 - (87 + dy), size: 12, font: bold, color: ink});
      if (k === 0) {
        put(pg, P.pid, 437, 109, 140); put(pg, P.support, 437, 154, 140);
        // fecha de nacimiento en el formato de la plantilla (MM / DD / AAAA)
        put(pg, mm, 450, 129, 30); put(pg, dd, 505, 129, 25); put(pg, yy, 546, 129, 34);
      }
      const ROW0 = k === 0 ? [183.5, 208.5, 234.5, 257.5, 280.5, 303.5, 327, 350] : [181.3, 206.3, 232.3, 255.3, 278.5, 301.6, 324.8, 348];
      const BLOCK = k === 0 ? 201.4 : 201.4;
      sheet.cards.slice(0, 6).forEach((c, i) => {
        const col = i % 2, row = Math.floor(i / 2), x = col ? 382 : 90, off = row * BLOCK, w = k === 0 ? 150 : 195;
        const L = ROW0.map(t => t + off);
        put(pg, c.name, x, L[0], k === 0 ? 150 : 195, 12, bold);
        put(pg, c.nature, x, L[1], w, 10); put(pg, c.ability, x, L[2], w); put(pg, c.item, x, L[3], w);
        c.moves.slice(0, 4).forEach((m, j) => put(pg, m.name, x, L[4 + j], w));
        if (k === 0 && c.stats) ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].forEach((st, j) => {
          const t = String(c.stats[st]), sz = 11, tw = font.widthOfTextAtSize(t, sz);
          pg.drawText(t, {x: (col ? 582 : 290) - tw, y: 792 - (232 + off + j * 23.1), size: sz, font, color: ink});
        });
      });
    });
    const bytes = await doc.save();
    const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
    const a = document.createElement('a'); a.href = url; a.download = `Hoja de equipo - ${(sheet.name || 'equipo').replace(/[^\w +.-]/g, '')}.pdf`; a.click();
    window.open(url, '_blank');
    setStatus('Hoja de equipo lista: revísala antes de imprimir.');
  } catch(e){ setStatus(ic('alerta') + ' No pude preparar la hoja: ' + esc(e.message || e)); }
}
