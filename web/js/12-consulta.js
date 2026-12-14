/* RooBot · v58: consulta rápida. Velocidades del meta (con tus Pokémon marcados) y calculadora de daño.
   Del rival se ve su hoja (naturaleza y objeto) pero no sus SP: por eso salen rangos, de 0 a 32 SP. */
let CONS_TAB = (() => { try { return localStorage.getItem('roobot.consTab') || 'vel'; } catch(e){ return 'vel'; } })();
let CONS_VEL = null, CONS_LISTA = null, CONS_TEAM = null;
const CV = {todos: false, twMio: false, twRival: false, tr: false, q: ''};
const CC = {atk: {lado: 'mio', i: 0}, def: null, atkMega: true, defMega: true, clima: 'auto', intim: false, mano: false, uno: false};

async function showConsulta(){
  const box = enterPage('consulta');
  const team = $('#team').value;
  if (CONS_TEAM !== team) { CONS_VEL = null; CONS_LISTA = null; CONS_TEAM = team; CC.atk = {lado: 'mio', i: 0}; CC.def = null; }
  box.innerHTML = `<div class="pg consulta">
    <div class="pg-h con-pk cab cab2"${pkVar('consulta')}><div><small>Lo que no se ve en la hoja del rival: sus SP. Por eso salen rangos.</small><h3>Consulta</h3></div>
      <div class="qk-tabs cs-tabs">
        <button data-ctab="vel" class="${CONS_TAB === 'vel' ? 'on' : ''}"><span class="qk-i">${ic('rayo')}</span><span><b>Velocidades del meta</b><small>Quién se mueve antes</small></span></button>
        <button data-ctab="calc" class="${CONS_TAB === 'calc' ? 'on' : ''}"><span class="qk-i">${ic('calc')}</span><span><b>Calculadora de daño</b><small>Cuánto quita cada ataque</small></span></button>
      </div>${pkImg('consulta')}</div>
    <div class="cs-body" id="csBody"><div class="empty"><span class="spin" style="display:inline-block"></span> Leyendo los equipos de la regulación…</div></div></div>`;
  for (const b of box.querySelectorAll('[data-ctab]')) b.onclick = () => {
    CONS_TAB = b.dataset.ctab; try { localStorage.setItem('roobot.consTab', CONS_TAB); } catch(e){}
    for (const x of box.querySelectorAll('[data-ctab]')) x.classList.toggle('on', x === b);
    pintaConsulta();
  };
  pintaConsulta();
}
async function pintaConsulta(){
  const body = $('#csBody'); if (!body) return;
  try {
    if (CONS_TAB === 'vel') {
      if (!CONS_VEL) CONS_VEL = await api('/api/consulta/velocidades?team=' + encodeURIComponent(CONS_TEAM || ''));
      if ($('#csBody') && CONS_TAB === 'vel') dibujaVel();
    } else {
      if (!CONS_LISTA) CONS_LISTA = await api('/api/consulta/lista?team=' + encodeURIComponent(CONS_TEAM || ''));
      if ($('#csBody') && CONS_TAB === 'calc') dibujaCalc();
    }
  } catch(e){ body.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}

/* ---------------- velocidades del meta ---------------- */
/* v71: también en «Mi equipo → Velocidades» (body, datos, estado y prefijo de los id) */
function dibujaVel(body = $('#csBody'), D = CONS_VEL, st = CV, px = 'cv'){
  if (!body) return;
  body.innerHTML = `<div class="cs-bar">
      <div class="seg">${[['0', 'Los más usados'], ['1', 'Todos']].map(([v, t]) => `<button data-todos="${v}" class="${+st.todos === +v ? 'on' : ''}">${t}</button>`).join('')}</div>
      <label class="cs-chk"><input type="checkbox" id="${px}TwM" ${st.twMio ? 'checked' : ''}> Viento Afín tuyo</label>
      <label class="cs-chk"><input type="checkbox" id="${px}TwR" ${st.twRival ? 'checked' : ''}> Viento Afín del rival</label>
      <label class="cs-chk"><input type="checkbox" id="${px}Tr" ${st.tr ? 'checked' : ''}> Espacio Raro</label>
      <span class="cs-q">${ic('lupa')}<input id="${px}Q" placeholder="Buscar Pokémon" value="${esc(st.q)}" autocomplete="off"></span>
    </div>
    <p class="cs-nota" id="${px}Nota"></p>
    <div class="cs-vel" id="${px}List"></div>`;
  const lista = () => listaVel(D, st, px);
  for (const b of body.querySelectorAll('[data-todos]')) b.onclick = () => { st.todos = b.dataset.todos === '1'; for (const x of body.querySelectorAll('[data-todos]')) x.classList.toggle('on', x === b); lista(); };
  $('#' + px + 'TwM').onchange = e => { st.twMio = e.target.checked; lista(); };
  $('#' + px + 'TwR').onchange = e => { st.twRival = e.target.checked; lista(); };
  $('#' + px + 'Tr').onchange = e => { st.tr = e.target.checked; lista(); };
  $('#' + px + 'Q').oninput = e => { st.q = e.target.value; lista(); };
  lista();
}
function listaVel(D = CONS_VEL, st = CV, px = 'cv'){
  const el = $('#' + px + 'List'); if (!el || !D) return;
  const q = toID(st.q || '');
  const vistos = new Set();
  let rows = D.rows.filter(r => {
    const k = [r.side, r.name, r.min, r.max, r.scarf, r.cond].join('|'); if (vistos.has(k)) return false; vistos.add(k);
    if (q && !toID(r.name).includes(q)) return false;
    return r.side === 'ours' || st.todos || q || (r.pct || 0) >= 4;
  }).map(r => {
    // (con su propio Viento Afín ya va x2: no se dobla otra vez)
    const k = /Viento Afín/.test(r.cond || '') ? 1 : r.side === 'ours' ? (st.twMio ? 2 : 1) : (st.twRival ? 2 : 1);
    return Object.assign({}, r, {lo: r.min * k, hi: r.max * k});
  });
  rows.sort((a, b) => st.tr ? (a.lo - b.lo || a.hi - b.hi) : (b.hi - a.hi || b.lo - a.lo));
  const vals = rows.flatMap(r => [r.lo, r.hi]);
  const lo = Math.max(0, Math.min(...vals) - 8), hi = Math.max(...vals) + 8, X = v => (100 * (v - lo) / (hi - lo || 1)).toFixed(2);
  $('#' + px + 'Nota').innerHTML = st.tr ? `Con <b>Espacio Raro</b> se mueve antes el <b>más lento</b>: arriba, los que se mueven primero.`
    : `Tus Pokémon, en dorado y con su velocidad exacta. Los del rival, de <b>0 a 32 SP</b> con su naturaleza más usada: si tu marca queda a la derecha de su barra, te mueves antes seguro. Con etiqueta, las variantes: con Scarf, con Liviano activado, con Viento Afín, con su clima… y en cuántos de los que lo usan sale. Sacados de ${D.equipos} equipos.`;
  el.innerHTML = rows.length ? rows.map(r => {
    const mio = r.side === 'ours';
    const cond = r.scarf ? 'Scarf' : r.cond;
    // v71: sin la etiqueta MEGA: el nombre («Salamence Mega») y el icono ya lo dicen
    const extra = [cond ? `<small class="cs-sc${r.scarf ? '' : ' hab'}" title="${esc(cond)}${r.condPct != null ? ` · lo llevan el ${r.condPct} % de los que usan ${esc(r.base || r.name)}` : ''}">${esc(cond)}${r.condPct != null && !mio ? ` · ${r.condPct} %` : ''}</small>` : ''].join('');
    return `<div class="cs-vr ${mio ? 'o' : 't'}">
      <span class="cs-vn">${pkIcon(r.name)}<b>${esc(r.name.replace(/-Mega(-[XYZ])?$/, m => m.replace('-Mega', ' Mega')))}</b>${extra}${mio ? '<small class="cs-tu">tuyo</small>' : r.pct ? `<small>${r.pct} %</small>` : ''}</span>
      <span class="pl-sb">${mio ? `<i class="pt" style="left:${X(r.lo)}%"></i>` : `<i class="rg" style="left:${X(r.lo)}%;width:${Math.max(0.6, X(r.hi) - X(r.lo)).toFixed(2)}%"></i>`}</span>
      <span class="cs-vv">${mio ? `<b>${r.lo}</b>` : `${r.lo}–<b>${r.hi}</b>`}</span></div>`;
  }).join('') : '<p class="muted">Nada con ese nombre.</p>';
  requestAnimationFrame(() => encajar(el, 120));
}

/* ---------------- calculadora de daño ---------------- */
function csCard(sel){
  const L = CONS_LISTA; if (!sel || !L) return null;
  if (sel.lado === 'mio') return L.mios[sel.i] ? Object.assign({tuyo: true}, L.mios[sel.i]) : null;
  const m = L.meta.find(x => x.base === sel.especie);
  return m ? Object.assign({pct: m.pct, varPct: m.varPct}, m.card) : null;
}
function csPicker(rol){
  const L = CONS_LISTA, sel = CC[rol], c = csCard(sel);
  const mega = rol === 'atk' ? CC.atkMega : CC.defMega;
  return `<div class="cs-pk" data-rol="${rol}">
    <span class="cs-rol">${rol === 'atk' ? 'Ataca' : 'Recibe'}</span>
    <div class="cs-sel">${c ? `${pkIcon(c.mega && mega ? c.mega.name : c.name, 'xl')}<div>
        <span class="cs-l1"><b>${esc(c.name)}</b>${c.mega && mega ? '<span class="mg-t">MEGA</span>' : ''}<span class="cs-ty">${((c.mega && mega ? c.mega.types : c.types) || []).map(tipoPill).join('')}</span>
          <em class="cs-org" title="${c.tuyo ? 'De tu equipo, con sus SP exactos' : `Del rival: su set más usado (lo lleva el ${c.varPct} % de los que usan ${esc(c.name)}). Sus SP no se ven: se calcula de 0 a 32`}">${c.tuyo ? 'tuyo' : `rival · set del ${c.varPct} %`}</em></span>
        <small>${c.itemNum != null ? itemIcoPx(c.itemNum, 18) : ''}${esc(c.item || 'Sin objeto')} · ${esc((c.mega && mega ? c.mega.ability : c.ability) || '')} · ${esc(c.nature || '')}</small></div>
        ${c.mega ? `<label class="cs-chk cs-mg"><input type="checkbox" data-mega="${rol}" ${mega ? 'checked' : ''}> Mega</label>` : ''}` : '<span class="muted">Elige un Pokémon</span>'}</div>
    <div class="cs-elige">${L.mios.map((m, i) => `<button class="cs-mio${sel && sel.lado === 'mio' && sel.i === i ? ' on' : ''}" data-i="${i}" title="${esc(m.name)}">${pkIcon(m.name)}</button>`).join('')}
      <span class="cs-q">${ic('lupa')}<input list="csMeta" data-buscar="${rol}" placeholder="Otro del meta…" value="${sel && sel.lado === 'meta' ? esc(sel.especie) : ''}" autocomplete="off"></span></div>
  </div>`;
}
function dibujaCalc(){
  const L = CONS_LISTA, body = $('#csBody');
  if (!CC.def) CC.def = L.meta.length ? {lado: 'meta', especie: L.meta[0].base} : {lado: 'mio', i: 1};
  if (!L.mios.length && CC.atk.lado === 'mio') CC.atk = {lado: 'meta', especie: (L.meta[1] || L.meta[0]).base};
  body.innerHTML = `<datalist id="csMeta">${L.meta.map(m => `<option value="${esc(m.base)}">${m.pct} % de los equipos</option>`).join('')}</datalist>
    <div class="cs-duelo">${csPicker('atk')}<button class="btn cs-swap" id="csSwap" title="Cambiar de lado">${ic('cambiar')}</button>${csPicker('def')}</div>
    <div class="cs-bar">
      <span class="cs-lbl lg">Clima</span><div class="seg">${[['auto', '<span class="lg3">Según habilidades</span><span class="sh3">Auto</span>'], ['none', 'Ninguno'], ['sun', 'Sol'], ['rain', 'Lluvia'], ['sand', 'Arena'], ['snow', 'Nieve']].map(([v, t]) => `<button data-clima="${v}" class="${CC.clima === v ? 'on' : ''}" title="${v === 'auto' ? 'El clima que pongan sus habilidades (Sequía, Nevada…)' : ''}">${t}</button>`).join('')}</div>
      <label class="cs-chk"><input type="checkbox" id="csIntim" ${CC.intim ? 'checked' : ''}> <span class="lg">Atacante con </span>−1 Ataque<span class="lg lg2"> (Intimidación)</span></label>
      <label class="cs-chk"><input type="checkbox" id="csMano" ${CC.mano ? 'checked' : ''}> Mano Amiga</label>
      <label class="cs-chk" title="Si solo queda un rival, los ataques a los dos no se reducen al 75 %"><input type="checkbox" id="csUno" ${CC.uno ? 'checked' : ''}> <span class="lg3">Un solo objetivo</span><span class="sh3">1 objetivo</span><span class="lg lg2"> (sin ×0,75)</span></label>
    </div>
    <div class="cs-res" id="csRes"><div class="empty"><span class="spin" style="display:inline-block"></span> Calculando…</div></div>`;
  for (const rol of ['atk', 'def']) {
    const pk = body.querySelector(`.cs-pk[data-rol="${rol}"]`);
    for (const b of pk.querySelectorAll('.cs-mio')) b.onclick = () => { CC[rol] = {lado: 'mio', i: +b.dataset.i}; dibujaCalc(); };
    const inp = pk.querySelector('[data-buscar]');
    inp.onchange = () => { const v = inp.value.trim(), m = L.meta.find(x => toID(x.base) === toID(v)); if (m) { CC[rol] = {lado: 'meta', especie: m.base}; dibujaCalc(); } };
    const mg = pk.querySelector('[data-mega]'); if (mg) mg.onchange = () => { CC[rol === 'atk' ? 'atkMega' : 'defMega'] = mg.checked; dibujaCalc(); };
  }
  $('#csSwap').onclick = () => { [CC.atk, CC.def] = [CC.def, CC.atk]; [CC.atkMega, CC.defMega] = [CC.defMega, CC.atkMega]; dibujaCalc(); };
  for (const b of body.querySelectorAll('[data-clima]')) b.onclick = () => { CC.clima = b.dataset.clima; for (const x of body.querySelectorAll('[data-clima]')) x.classList.toggle('on', x === b); calcula(); };
  $('#csIntim').onchange = e => { CC.intim = e.target.checked; calcula(); };
  $('#csMano').onchange = e => { CC.mano = e.target.checked; calcula(); };
  $('#csUno').onchange = e => { CC.uno = e.target.checked; calcula(); };
  calcula();
}
let CALC_N = 0;
const CLIMA_ES = {sunnyday: 'Sol', desolateland: 'Sol intenso', raindance: 'Lluvia', primordialsea: 'Lluvia intensa', sandstorm: 'Arena', snowscape: 'Nieve', hail: 'Granizo'};
const CAMPO_ES = {grassyterrain: 'Campo de Hierba', electricterrain: 'Campo Eléctrico', psychicterrain: 'Campo Psíquico', mistyterrain: 'Campo de Niebla'};
const VEREDICTO = {
  seguro: ['ko', 'KO seguro', 'Lo deja KO de un golpe pase lo que pase.'],
  posible: ['ko2', 'Puede ser KO', 'Según sus SP o la tirada de daño, puede dejarlo KO de un golpe.'],
  aguanta: ['agu', 'Aguanta con 1 PS', 'Le quitaría toda la vida, pero con la vida entera aguanta el golpe con 1 PS.'],
  dos: ['dos', 'KO en 2 golpes', 'Con dos golpes cae seguro.'],
  dos2: ['dos2', 'Quizá KO en 2', 'Con dos golpes puede caer, según sus SP o las tiradas.'],
  tres: ['tres', '3 golpes o más', 'Necesita tres golpes o más.'],
  nada: ['nada', 'No le afecta', 'Es inmune a este ataque (por tipo o por habilidad).'],
};
function veredicto(m){
  if (m.immune) return 'nada';
  if (m.ko1 === 'seguro' || m.ko1 === 'posible' || m.ko1 === 'aguanta') return m.ko1;
  return m.ko2 === 'seguro' ? 'dos' : m.ko2 === 'posible' ? 'dos2' : 'tres';
}
async function calcula(){
  const n = ++CALC_N, res = $('#csRes'); if (!res) return;
  let r;
  try { r = await api('/api/consulta/calc', {team: CONS_TEAM, atk: CC.atk, def: CC.def, atkMega: CC.atkMega, defMega: CC.defMega, clima: CC.clima,
                                            intim: CC.intim, mano: CC.mano, spread: CC.uno ? false : null}); }
  catch(e){ if (n === CALC_N) res.innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; return; }
  if (n !== CALC_N || !$('#csRes')) return;
  const cat = {Physical: 'Físico', Special: 'Especial'};
  const dañinos = r.moves.filter(m => m.category !== 'Status').sort((a, b) => (b.max || 0) - (a.max || 0));
  const estado = r.moves.filter(m => m.category === 'Status');
  const mejor = dañinos.find(m => !m.immune);
  const filas = dañinos.map(m => {
    const v = VEREDICTO[veredicto(m)];
    const a = Math.min(m.min || 0, 100), b = Math.min(m.max || 0, 100);
    const tiradas = m.ko1 === 'posible' && m.tiradasHi != null && !r.atkVar && !r.defVar ? ` · ${m.tiradasHi} de 16 tiradas` : '';
    return `<div class="cs-mv${m === mejor ? ' top' : ''}">
      <span class="cs-mn"><i class="tyi" style="--tc:${TYPE_COLORS[m.type]}">${typeIcon(m.type)}${typeImg(m.type)}</i><b>${esc(m.name)}${m === mejor ? ' <em class="cs-top">más daño</em>' : ''}</b>
        <small>${esc(TYPE_ES[m.type] || m.type)} · ${cat[m.category] || ''} ${m.bp || ''}${m.spread ? ' · a los dos (×0,75)' : ''}${m.hits && m.hits[1] > 1 ? ` · ${m.hits[0] === m.hits[1] ? m.hits[0] : m.hits[0] + '–' + m.hits[1]} golpes` : ''}${m.acc && m.acc < 100 ? ` · ${m.acc} % precisión` : ''}</small></span>
      <span class="cs-rb" title="De ${fmtPct(m.min || 0)} % a ${fmtPct(m.max || 0)} % de su vida">${m.immune ? '' : `<i class="cs-r${m.max >= 100 ? ' ko' : ''}" style="left:${a}%;width:${Math.max(0.8, b - a)}%"></i>`}<i class="cs-50"></i></span>
      <span class="cs-pc">${m.immune ? '<b>0 %</b>' : `<b>${fmtPct(m.min)}–${fmtPct(m.max)} %</b>`}${m.dmin != null ? `<small>${m.dmin}–${m.dmax} de ${m.hp} PS</small>` : ''}</span>
      <span class="cs-v ${v[0]}" title="${esc(v[2] + (m.aguanta ? ` (${m.aguanta})` : ''))}">${v[1]}${m.aguanta ? ` <small>${esc(m.aguanta)}</small>` : ''}${tiradas ? `<small>${tiradas.slice(3)}</small>` : ''}</span></div>`;
  }).join('');
  const quien = (x, v) => `${pkIcon(x.species)}<b>${esc(x.species.replace(/-Mega(-[XYZ])?$/, m => m.replace('-Mega', ' Mega')))}</b><small>${v ? 'rival' : 'tuyo'}</small>`;
  const chips = [CLIMA_ES[r.weather], CAMPO_ES[r.terrain], CC.intim ? '−1 Ataque' : '', CC.mano ? 'Mano Amiga' : '', CC.uno ? 'Un solo objetivo' : ''].filter(Boolean);
  const sp = r.atkVar && r.defVar ? 'los dos sin SP conocidos' : r.atkVar ? 'el atacante con 0 a 32 SP en ataque' : r.defVar ? 'el defensor con 0 a 32 SP en PS y defensas' : '';
  res.innerHTML = `<div class="cs-hd"><span class="cs-who">${quien(r.attacker, r.atkVar)}<span class="cs-fl">→</span>${quien(r.defender, r.defVar)}</span>
      ${chips.map(c => `<span class="cs-ch">${esc(c)}</span>`).join('')}
      <span class="cs-ley" title="Del rival no se ven los SP: la barra va de su peor caso a su mejor caso, con las 16 tiradas de daño.">${sp ? `Rango: ${esc(sp)} · ` : 'Con las 16 tiradas · '}raya = 50 % · barra roja = puede ser KO</span></div>
    ${filas || '<p class="muted">No tiene ataques que hagan daño.</p>'}
    ${estado.length ? `<p class="cs-est">De estado: ${estado.map(m => esc(m.name)).join(', ')}</p>` : ''}`;
  requestAnimationFrame(() => encajar(res, 120));
}
const fmtPct = x => (Math.round(x * 10) / 10).toLocaleString('es-ES');
