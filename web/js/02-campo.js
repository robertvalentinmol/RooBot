/* RooBot · el campo, los banquillos y los botones de cada Pokémon. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- dibujo del campo ---------------- */
function hpColor(p){ return p>50?'var(--hp-g)':p>20?'var(--hp-y)':'var(--hp-r)'; }
/* v56: placa compacta (como en los juegos): objeto + nombre + PS en una línea, la barra, y los avisos en pequeño.
   La habilidad, el objeto y lo demás salen al pasar el ratón por el Pokémon. */
function statHTML(m, mine){
  const tags = [];
  if (m.status) tags.push(`<span class="tag st-${m.status}">${ES.status[m.status]||m.status}</span>`);
  for (const [k,v] of Object.entries(m.boosts||{})) tags.push(`<span class="tag ${v>0?'up':'down'}">${v>0?'▲':'▼'}${Math.abs(v)} ${ES.boost[k]||k}</span>`);
  if (m.isMega) tags.push('<span class="tag mega" title="Megaevolucionado">MEGA</span>');
  if (m.firstTurn) tags.push(`<span class="tag new" title="Recién salido: Fake Out funciona este turno">${ic('rayo')}Nuevo</span>`);
  if (m.stall) tags.push(`<span class="tag prot" title="Se protegió el turno anterior: si vuelve a usar Protect (o Detect, Wide Guard…) sólo sale el ${m.stallPct} % de las veces">${ic('escudo')}${m.stallPct}%</span>`);
  if (m.psyProtected) tags.push(`<span class="tag ico psy" title="En el suelo con Campo Psíquico: inmune a Fake Out y a los movimientos con prioridad">${it('psychic', 'p')}</span>`);
  else if (m.prioShield) tags.push(`<span class="tag ico psy" title="${esc(m.prioShield)} en su bando: inmune a Fake Out y a la prioridad">${ic('escudo')}</span>`);
  // v63: placa moderna con el sprite en un círculo que asoma por la izquierda (como en Champions), la franja del
  // color del tipo, la barra con marcas cada 25 %, el % en grande, el objeto a la vista y los PS exactos de los tuyos
  const sexo = m.gender === 'M' ? '<span class="sx m" title="Macho">♂</span>' : m.gender === 'F' ? '<span class="sx f" title="Hembra">♀</span>' : '';
  const obj = m.item ? `<span class="pv-it" title="${esc(m.item)}${m.ability ? ' · ' + esc(m.ability) : ''}">${itemIcoPx(m.itemNum, 16)}<span>${esc(m.item)}</span></span>`
    : `<span class="pv-it sin" title="Sin objeto"><span>Sin objeto</span></span>`;
  const pc = m.hpPct, cls = pc > 50 ? '' : pc > 20 ? ' pv-med' : ' pv-baja';
  return `<span class="pv-sp" aria-hidden="true"></span>
    <div class="nm"><span class="name">${esc(m.name)}</span>${sexo}</div>
    <div class="hpr${cls}"><div class="bar"><i style="width:${pc}%;background:${hpColor(pc)}"></i></div><b class="pct">${pc}%</b></div>
    <div class="pv-pie">${obj}${mine && m.maxhp ? `<span class="pv-ps" title="${m.hp} de ${m.maxhp} PS">${m.hp}/${m.maxhp} PS</span>` : ''}</div>
    ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}`;
}
/* v54: objeto (con su icono oficial de Showdown) y habilidad, debajo de la barra */
function itemIco(num){
  if (num == null) return '';
  return `<i class="itm" style="background-position:-${(num % 16) * 24}px -${Math.floor(num / 16) * 24}px"></i>`;
}
function objHab(m){
  if (!m.item && !m.ability) return '';
  return `<div class="oh" title="${esc((m.item || 'Sin objeto') + ' · ' + (m.ability || ''))}">${m.item ? `${itemIco(m.itemNum)}<span class="it">${esc(m.item)}</span>` : '<span class="it muted">Sin objeto</span>'}${m.ability ? `<span class="ab">${esc(m.ability)}</span>` : ''}</div>`;
}
function drawField(){
  const v = POS.view, wrap = $('#mons'); wrap.innerHTML = '';
  for (const [s, key] of [[1,'foe'],[0,'me']]) {
    const side = v.sides[s];
    for (const m of side.pokemon) {
      if (!m.active || m.slot === null) continue;
      const el = document.createElement('div');
      el.className = `mon ${key} ${key}${m.slot} enter`; el.dataset.side = s; el.dataset.slot = m.slot;
      el.appendChild(spriteImg(m, s === 0));
      wrap.appendChild(el);
      const st = document.createElement('div');
      st.className = `stat s${key==='foe'?'f':'m'}${m.slot}${s===0?' mine':''}`; st.dataset.side = s; st.dataset.slot = m.slot;
      st.innerHTML = statHTML(m, s===0); wrap.appendChild(st);
      st.classList.add('pv'); st.style.setProperty('--tc', TYPE_COLORS[(m.types || [])[0]] || '#7a6cf0');
      const spc = st.querySelector('.pv-sp'); if (spc) spc.appendChild(homeImg(m, false, () => iconImg(m)));
      for (const t of [el, st]) { t.onmousemove = e => showTip(e, m, s===0); t.onmouseleave = hideTip; }
    }
  }
  const f = v.field, info = [];
  const stage = $('#stage'), W = (f.weather || '').replace(/\s/g, '').toLowerCase();
  stage.classList.toggle('fx-rain', /rain|primordial/.test(W)); stage.classList.toggle('fx-sun', /sunny|desolate/.test(W));
  stage.classList.toggle('fx-sand', /sand/.test(W)); stage.classList.toggle('fx-snow', /snow|hail/.test(W));
  stage.classList.toggle('fx-tr', !!f.trickroom);
  const T = (f.terrain || '').toLowerCase();
  for (const t of ['grassy', 'electric', 'psychic', 'misty']) stage.classList.toggle('fx-' + t, T.startsWith(t));
  // el campo, sobre el suelo (v52): una capa con su color y su efecto
  if (!stage.querySelector('.terreno')) { const tr = document.createElement('div'); tr.className = 'terreno'; tr.innerHTML = '<i></i><i></i><i></i>'; stage.prepend(tr); }
  stage.classList.toggle('fx-tw0', !!(v.sides[0].conditions || {}).tailwind); stage.classList.toggle('fx-tw1', !!(v.sides[1].conditions || {}).tailwind);
  // rótulos del campo (v52): icono, color de su tipo y los turnos que quedan aparte
  const clima = /rain|primordial/.test(W) ? 'lluvia' : /sunny|desolate/.test(W) ? 'sol' : /sand/.test(W) ? 'arena' : /snow|hail/.test(W) ? 'nieve' : '';
  if (f.weather) info.push([`cl ${clima}`, ES.weather[f.weather]||f.weather, f.weatherTurns]);
  if (f.terrain) info.push([`te ${['grassy', 'electric', 'psychic', 'misty'].find(t => T.startsWith(t)) || ''}`, ES.terrain[f.terrain]||f.terrain, f.terrainTurns]);
  if (f.trickroom) info.push(['tr', 'Espacio Raro', f.trickroom]);
  for (const [s, who] of [[0,'mio'],[1,'riv']]) for (const [c,t] of Object.entries(v.sides[s].conditions||{}))
    info.push([`co ${who} ${/tailwind/i.test(c) ? 'viento' : /reflect|lightscreen|auroraveil/i.test(c) ? 'muro' : ''}`, `${ES.cond[c]||c} ${s ? 'rival' : 'tuyo'}`, t]);
  if (v.sides[0].megaUsed) info.push(['mg', 'Tu Mega usada', null]); if (v.sides[1].megaUsed) info.push(['mg riv', 'Mega rival usada', null]);
  $('#fieldinfo').innerHTML = info.map(([c, x, t]) => `<span class="fch ${c}">${esc(x)}${t != null ? `<b>${esc(t)}</b>` : ''}</span>`).join('');
  const rv = POS.rival.length > 34 ? POS.rival.slice(0, 32) + '…' : POS.rival;
  $('#kindbadge').textContent = `${POS.focus ? 'Punto débil: ' + POS.focus.label + ' · ' : ''}${POS.amenaza ? 'vs ' + POS.amenaza + ' · ' : ''}${POS.review ? 'Repaso · ' : ''}${ES.kind[POS.kind]||POS.kind} · turno ${POS.turn} · vs ${rv}${POS.realistic ? ' · realista' : ''}`; $('#kindbadge').title = POS.rival;
  drawTeamBar();
}
/* ---------------- banquillos de ambos equipos ---------------- */
function tbIcon(m, o={}){
  const d=document.createElement('div'); d.className='tbm'+(o.act?' act':'')+(o.fnt?' fnt':'')+(o.unk?' unk':'');
  d.appendChild(iconImg(m));
  if (o.hp!=null) d.insertAdjacentHTML('beforeend',`<span class="mini"><i style="width:${o.hp}%;background:${hpColor(o.hp)}"></i></span>`);
  d.insertAdjacentHTML('beforeend',`<span class="nm">${esc(m.name)}</span>`);
  if (o.tip) { d.onmousemove=e=>showTip(e,o.tip,!!o.mine); d.onmouseleave=hideTip; } else d.title = m.name;
  return d;
}
function drawTeamBar(){
  const tb=$('#teambar'); tb.innerHTML=''; tb.className='on';
  const v=POS.view;
  const group=(title,sub)=>{ const d=document.createElement('div'); d.className='tb';
    d.innerHTML=`<h5>${title} <small>${sub}</small></h5><div class="icons"></div>`; tb.appendChild(d); return d.querySelector('.icons'); };
  const mine=group('Tu equipo','· los 4 que trajiste');
  for (const m of v.sides[0].pokemon) mine.appendChild(tbIcon(m,{act:m.active,fnt:m.fainted,hp:m.hpPct,tip:m,mine:true}));
  if (POS.hiddenBench) {
    const foe=group('Rival', POS.kind === 'lead' ? '· su hoja de 6: dos de los que no están en campo vienen atrás'
                                                 : '· su hoja de 6: con borde punteado, los que aún no ha sacado (no sabes si los trajo)');
    const act=v.sides[1].pokemon;
    for (const n of POS.preview.theirs) {
      const a=act.find(m=>toID(n).startsWith(toID(m.baseSpecies)));
      const sheet=(POS.theirsSheet||[]).find(c=>c.name===n);
      foe.appendChild(a ? tbIcon(a,{act:a.active,fnt:a.fainted,hp:a.hpPct,tip:a}) : tbIcon(sheet||monFromName(n),{unk:true,tip:sheet}));
    }
  } else {
    const foe=group('Rival','· los 4 que trajo');
    for (const m of v.sides[1].pokemon) foe.appendChild(tbIcon(m,{act:m.active,fnt:m.fainted,hp:m.hpPct,tip:m}));
  }
}
/* v57: tabla de tipos (ataque → defensa: multiplicador; lo que no sale es ×1) */
const EFIC = {
  Normal: {Rock: .5, Ghost: 0, Steel: .5},
  Fire: {Fire: .5, Water: .5, Grass: 2, Ice: 2, Bug: 2, Rock: .5, Dragon: .5, Steel: 2},
  Water: {Fire: 2, Water: .5, Grass: .5, Ground: 2, Rock: 2, Dragon: .5},
  Electric: {Water: 2, Electric: .5, Grass: .5, Ground: 0, Flying: 2, Dragon: .5},
  Grass: {Fire: .5, Water: 2, Grass: .5, Poison: .5, Ground: 2, Flying: .5, Bug: .5, Rock: 2, Dragon: .5, Steel: .5},
  Ice: {Fire: .5, Water: .5, Grass: 2, Ice: .5, Ground: 2, Flying: 2, Dragon: 2, Steel: .5},
  Fighting: {Normal: 2, Ice: 2, Poison: .5, Flying: .5, Psychic: .5, Bug: .5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: .5},
  Poison: {Grass: 2, Poison: .5, Ground: .5, Rock: .5, Ghost: .5, Steel: 0, Fairy: 2},
  Ground: {Fire: 2, Electric: 2, Grass: .5, Poison: 2, Flying: 0, Bug: .5, Rock: 2, Steel: 2},
  Flying: {Electric: .5, Grass: 2, Fighting: 2, Bug: 2, Rock: .5, Steel: .5},
  Psychic: {Fighting: 2, Poison: 2, Psychic: .5, Dark: 0, Steel: .5},
  Bug: {Fire: .5, Grass: 2, Fighting: .5, Poison: .5, Flying: .5, Psychic: 2, Ghost: .5, Dark: 2, Steel: .5, Fairy: .5},
  Rock: {Fire: 2, Ice: 2, Fighting: .5, Ground: .5, Flying: 2, Bug: 2, Steel: .5},
  Ghost: {Normal: 0, Psychic: 2, Ghost: 2, Dark: .5},
  Dragon: {Dragon: 2, Steel: .5, Fairy: 0},
  Dark: {Fighting: .5, Psychic: 2, Ghost: 2, Dark: .5, Fairy: .5},
  Steel: {Fire: .5, Water: .5, Electric: .5, Ice: 2, Rock: 2, Steel: .5, Fairy: 2},
  Fairy: {Fire: .5, Fighting: 2, Poison: .5, Dragon: 2, Dark: 2, Steel: .5},
};
// habilidades que cambian lo que le entra (las más vistas en VGC)
const HAB_EFIC = {
  Levitate: {Ground: 0}, 'Earth Eater': {Ground: 0}, 'Flash Fire': {Fire: 0}, 'Well-Baked Body': {Fire: 0},
  'Water Absorb': {Water: 0}, 'Storm Drain': {Water: 0}, 'Dry Skin': {Water: 0}, 'Volt Absorb': {Electric: 0},
  'Lightning Rod': {Electric: 0}, 'Motor Drive': {Electric: 0}, 'Sap Sipper': {Grass: 0},
  'Thick Fat': {Fire: .5, Ice: .5}, Heatproof: {Fire: .5}, 'Water Bubble': {Fire: .5}, 'Purifying Salt': {Ghost: .5}, Fluffy: {Fire: 2},
};
function eficacias(types, ability){
  const out = {};
  for (const at of Object.keys(EFIC)) {
    let k = 1;
    for (const d of types || []) k *= EFIC[at][d] ?? 1;
    const h = (HAB_EFIC[ability] || {})[at];
    if (h != null) k = h === 0 ? 0 : k * h;
    out[at] = k;
  }
  return out;
}
function debilHTML(types, ability, titulo){
  const ef = eficacias(types, ability), g = f => Object.keys(ef).filter(t => f(ef[t]));
  const pills = l => l.map(tipoPill).join('');
  const x4 = g(v => v >= 4), x2 = g(v => v >= 2 && v < 4), res = g(v => v > 0 && v < 1), inm = g(v => v === 0);
  const hab = HAB_EFIC[ability] ? ` <span class="k">(con ${esc(ability)})</span>` : '';
  return `<div class="tip-ef">${titulo ? `<div class="tef-t">${titulo}</div>` : ''}
    ${x4.length ? `<div class="tef"><span class="tef-k x4">×4</span><span>${pills(x4)}</span></div>` : ''}
    ${x2.length ? `<div class="tef"><span class="tef-k x2">×2</span><span>${pills(x2)}</span></div>` : ''}
    ${res.length ? `<div class="tef"><span class="tef-k rs">½</span><span>${pills(res)}</span></div>` : ''}
    ${inm.length ? `<div class="tef"><span class="tef-k in">×0</span><span>${pills(inm)}${hab}</span></div>` : ''}</div>`;
}
/* v63: el recuadro al pasar el ratón, al estilo de Champions: arriba PS, tipos, habilidad y objeto; en medio los
   cambios de estadísticas (triángulos y multiplicador); debajo lo de RooBot (velocidad, avisos, ataques, debilidades) */
const DT_ST = [['atk', 'Ataque'], ['def', 'Defensa'], ['spa', 'At. Esp.'], ['spd', 'Def. Esp.'], ['spe', 'Velocidad'], ['accuracy', 'Precisión'], ['evasion', 'Evasión']];
const multEtapa = (k, n) => (k === 'accuracy' || k === 'evasion') ? (n >= 0 ? (3 + n) / 3 : 3 / (3 - n)) : (n >= 0 ? (2 + n) / 2 : 2 / (2 - n));
const fmtX = x => '×' + (Math.round(x * 100) / 100).toLocaleString('es-ES', {minimumFractionDigits: 1, maximumFractionDigits: 2});
function showTip(e, m, mine){
  const t = $('#tip');
  const b = m.boosts || {}, pc = m.hpPct ?? 100;
  const sexo = m.gender === 'M' ? '<span class="sx m">♂</span>' : m.gender === 'F' ? '<span class="sx f">♀</span>' : '';
  const hp = mine && m.maxhp ? `${m.hp}<small>/${m.maxhp}</small>` : `${pc}<small>%</small>`;
  let h = `<div class="dtc"><div class="dt-h" style="--tc:${TYPE_COLORS[(m.types || [])[0]] || '#7a6cf0'}">
      <div class="dt-l1"><b>${esc(m.name)}</b>${sexo}<span class="dt-hp">${hp}</span></div>
      <div class="dt-bar"><i style="width:${pc}%;background:${hpColor(pc)}"></i></div>
      <div class="dt-l2"><span class="types">${(m.types || []).map(tipoPill).join('')}</span><span class="dt-ab">${esc(m.ability || '?')}</span></div>
      <div class="dt-l3">${m.item ? `${itemIcoPx(m.itemNum, 18)}${esc(m.item)}` : '<span class="k">Sin objeto</span>'}${m.status ? `<span class="tag st-${m.status}">${ES.status[m.status] || m.status}</span>` : ''}</div></div>
    <div class="dt-st">${DT_ST.map(([k, l]) => {
      const n = b[k] || 0, val = mine && m.stats && m.stats[k] ? `<em>${m.stats[k]}</em>` : '';
      const tri = n ? Array.from({length: Math.abs(n)}, () => `<i class="${n > 0 ? 'up' : 'dn'}"></i>`).join('') : '';
      return `<div class="dt-r${n ? ' ' + (n > 0 ? 'up' : 'dn') : ''}"><span>${l}${val}</span><span class="dt-tri">${tri}</span><span class="dt-x">${fmtX(multEtapa(k, n))}</span></div>`;
    }).join('')}</div><div class="dt-x2">`;
  if (m.psyProtected) h += `<p class="dt-av psy">En el suelo con Campo Psíquico: inmune a Fake Out y a la prioridad</p>`;
  else if (m.prioShield) h += `<p class="dt-av psy">${esc(m.prioShield)} en su bando: inmune a Fake Out y a la prioridad</p>`;
  if (m.firstTurn) h += `<p class="dt-av nuevo">Acaba de entrar: Fake Out funciona este turno</p>`;
  else if (m.active && (m.moves || []).some(x => FIRST_TURN_MOVES.includes(x.id))) h += `<p class="dt-av">Lleva más de un turno en el campo: Fake Out fallaría</p>`;
  const ks = multEtapa('spe', b.spe || 0);
  if (mine && m.stats) {
    const v = m.stats.spe, ef = Math.floor(v * ks);
    h += `<p><b class="dt-k">Velocidad</b> <b class="oro">${v}</b>${b.spe ? ` · ahora <b class="oro">${ef}</b>` : ''} · ${esc(m.nature || '')}</p>`;
  } else {
    const lo = Math.floor((m.baseSpe + 20) * ks), hi = Math.floor((m.baseSpe + 52) * ks);
    h += `<p><b class="dt-k">Velocidad</b> base ${m.baseSpe} · <b class="oro">${lo}–${hi}</b> según sus SP${b.spe ? ' (ya con el cambio)' : ''}</p>`;
  }
  if (m.ability === 'Unburden') h += `<p class="dt-av">Liviano: si gasta ${m.item ? esc(m.item) : 'su objeto'}, su velocidad se dobla</p>`;
  if (m.mega) h += `<p><b class="dt-k">Mega</b> ${esc(m.mega.name)} · ${esc(m.mega.ability)} · vel. base ${m.mega.baseSpe}</p>`;
  h += '<div class="mvl">' + (m.moves || []).map(x => `<span style="background:${TYPE_COLORS[x.realType || x.type] || '#ccc'}">${esc(x.name)}</span>`).join('') + '</div>';
  // v57: a qué es débil el rival (y, si aún puede megaevolucionar con otros tipos, también su Mega)
  if (!mine && (m.types || []).length) {
    h += debilHTML(m.types, m.ability, 'Débil a');
    const mg = m.mega;
    const igual = (a, c) => JSON.stringify(eficacias(a.types, a.ability)) === JSON.stringify(eficacias(c.types, c.ability));
    if (mg && !m.isMega && (mg.types || []).length && !igual(mg, m))
      h += debilHTML(mg.types, mg.ability, `Si megaevoluciona <span class="types">${mg.types.map(tipoPill).join('')}</span>`);
  }
  h += '</div></div>';
  t.innerHTML = h; t.classList.add('dt'); t.style.display = 'block';
  const z = typeof ZOOM === 'function' ? ZOOM() : 1, r = t.getBoundingClientRect();
  t.style.left = Math.max(6, Math.min(e.clientX + 16, innerWidth / z - r.width - 10)) + 'px';
  t.style.top = Math.max(6, Math.min(e.clientY + 16, innerHeight / z - r.height - 10)) + 'px';
}
function hideTip(){ $('#tip').style.display='none'; $('#tip').classList.remove('arriba', 'dt'); }
/* v54: un recuadro encima de un elemento (el daño de un ataque) */
function tipEncima(el, html){
  const t = $('#tip'), z = typeof ZOOM === 'function' ? ZOOM() : 1;
  t.innerHTML = html; t.classList.remove('dt'); t.classList.add('arriba'); t.style.display = 'block';
  const r = el.getBoundingClientRect(), q = t.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(r.left + r.width / 2 - q.width / 2, innerWidth / z - q.width - 8)) + 'px';
  t.style.top = (r.top - q.height - 8 >= 4 ? r.top - q.height - 8 : r.bottom + 8) + 'px';
}

/* ---------------- controles (como en Showdown) ---------------- */
function foeName(t){ const f=POS.view.sides[1].pokemon.find(m=>m.active && m.slot===t-1); return f?f.name:'rival '+t; }
function drawControls(){
  const c = $('#controls'); c.innerHTML = '';
  const mine = POS.view.sides[0].pokemon;
  for (const slot of [0,1]) {
    const opts = POS.view.options[slot];
    const me = mine.find(m=>m.active && m.slot===slot);
    if (!me || !opts.length || opts.every(o=>o.kind==='pass')) { PICK[slot] = opts[0] || {choice:'pass',label:'pass',kind:'pass'}; continue; }
    const box = document.createElement('div'); box.className='slot';
    const pick = PICK[slot];
    const head = document.createElement('div'); head.className='slot-h';
    const ico = document.createElement('div'); ico.className='ico'; ico.appendChild(iconImg(me));
    head.appendChild(ico);
    head.insertAdjacentHTML('beforeend', `<h3>¿Qué hará <em>${esc(me.name)}</em>?</h3>${pick?`<span class="done">✔ ${esc(pick.label.split(': ').slice(1).join(': ')||pick.label)}</span>`:''}`);
    box.appendChild(head);
    const grid = document.createElement('div'); grid.className='moves mvcs';
    const megaAllowed = opts.some(o=>o.mega);
    const megaOn = PEND[slot]?.mega ?? (pick?.mega || false);
    for (const mv of me.moves) {
      const ok = opts.some(o=>o.kind==='move' && o.move===mv.id);
      // v63: botón al estilo de Champions: píldora del color del tipo, el icono en un círculo, los PP a la derecha y,
      // debajo del nombre, cuánto le entra a cada rival (en dobles hay dos)
      const b = document.createElement('button'); b.className='mvc'; b.disabled=!ok || BUSY;
      const tipo = mv.realType || mv.type;
      const col = TYPE_COLORS[tipo]||'#ddd';
      b.style.setProperty('--tc', col);
      const sel = (PEND[slot]?.move===mv.id) || (pick && pick.move===mv.id);
      if (sel) b.classList.add('sel');
      const effs = Object.entries(mv.eff || {});
      const tgtElegido = pick && pick.move === mv.id && pick.target > 0 ? String(pick.target) : null;
      const xs = x => x === 0 ? '×0' : x === 0.25 ? '×¼' : x === 0.5 ? '×½' : '×' + x;
      const cl = x => x === 0 ? 'x0' : x >= 2 ? 'xs' : x < 1 ? 'xr' : 'x1';
      let sub;
      const usables = me.moves.filter(x => opts.some(o => o.kind === 'move' && o.move === x.id)).length;
      const motivo = mv.pp === 0 ? 'Sin PP' : FIRST_TURN_MOVES.includes(mv.id) && !me.firstTurn ? 'Sólo el primer turno'
        : /^Choice /.test(me.item || '') && usables === 1 ? `Atado a otro ataque (${me.item})` : 'No se puede usar ahora';
      if (!ok) sub = `<span class="ef x0">${esc(motivo)}</span>`;
      else if (effs.length && effs.every(([, e]) => e.x === 0)) { sub = '<span class="ef x0">Sin efecto</span>'; b.classList.add('nulo'); }
      else if (effs.length) sub = effs.filter(([k]) => !tgtElegido || k === tgtElegido)
        .map(([, e]) => `<span class="ef ${cl(e.x)}" title="${esc(e.name)}: ${xs(e.x)}">${tgtElegido ? '→ ' : ''}${esc(e.name)} <b>${xs(e.x)}</b></span>`).join('');
      else sub = `<span class="ef">${mv.category === 'Status' ? 'Estado' : esc(ES.cat[mv.category] || mv.category)}${mv.priority ? ` · prioridad ${mv.priority > 0 ? '+' : ''}${mv.priority}` : ''}</span>`;
      if (ok && effs.length && mv.priority) sub += `<span class="ef">prio ${mv.priority > 0 ? '+' : ''}${mv.priority}</span>`;
      b.innerHTML = `<span class="tyi">${typeIcon(tipo)}${typeImg(tipo)}</span><span class="cv-t"><span class="n">${esc(mv.name)}</span><span class="cv-e">${sub}</span></span>
        <b class="cv-pp" title="${mv.pp} de ${mv.maxpp} PP">${mv.pp}<small>/${mv.maxpp}</small></b>`;
      b.title = mv.desc || '';
      // v54: el daño aproximado a cada rival, al pasar el ratón
      const dm = Object.values(mv.dmg || {});
      if (dm.length) {
        b.title = '';
        const html = `<div class="dmgtip" style="--tc:${col}"><small>Daño aprox. (sin crítico)</small>${dm.map(d => `<span><b>${esc(d.name)}</b><i>${d.lo === d.hi ? d.hi : d.lo + '–' + d.hi} %</i>${d.ko ? `<em class="${d.ko}">${d.ko === 'seguro' ? 'KO' : 'KO posible'}</em>` : ''}</span>`).join('')}${mv.desc ? `<small class="ds">${esc(mv.desc)}</small>` : ''}</div>`;
        let tm = null;
        b.onmouseenter = () => { if (b.disabled) return; tm = setTimeout(() => tipEncima(b, html), 250); };
        b.onmouseleave = () => { clearTimeout(tm); hideTip(); };
      }
      b.insertAdjacentHTML('beforeend', moveBadge(me, mv));
      b.onclick = () => chooseMove(slot, mv.id);
      grid.appendChild(b);
    }
    box.appendChild(grid);
    const row = document.createElement('div'); row.className='row';
    if (megaAllowed) {
      const otherMega = PICK[1-slot]?.mega;
      const lab = document.createElement('label'); lab.className='megachk';
      lab.innerHTML = `<input type="checkbox" ${megaOn?'checked':''} ${otherMega||BUSY?'disabled':''}> Megaevolucionar`;
      lab.querySelector('input').onchange = e => { PEND[slot] = Object.assign({}, PEND[slot]||{}, {mega:e.target.checked});
        if (PICK[slot]?.kind==='move') { const o = findOpt(slot, PICK[slot].move, PICK[slot].target, e.target.checked); if (o) PICK[slot]=o; }
        drawControls(); };
      row.appendChild(lab);
    }
    // objetivos pendientes
    if (PEND[slot]?.move && !pick) {
      const targets = [...new Set(opts.filter(o=>o.kind==='move' && o.move===PEND[slot].move).map(o=>o.target))];
      if (targets.length > 1) {
        row.appendChild(Object.assign(document.createElement('span'),{textContent:'Objetivo',className:'lab'}));
        for (const t of targets) {
          const b=document.createElement('button'); b.className='btn tgt';
          b.textContent = t>0 ? foeName(t) : 'Aliado';
          const mvd = me.moves.find(x => x.id === PEND[slot].move) || {};
          const warn = t>0 && ((mvd.blocked||{})[t] || (mvd.weak||{})[t]);
          if (warn) { b.textContent += ` (${warn})`; b.style.borderColor = (mvd.blocked||{})[t] ? 'var(--bad)' : 'var(--ok)'; }
          b.onclick = () => { const o=findOpt(slot, PEND[slot].move, t, !!PEND[slot].mega); if(o){PICK[slot]=o; PEND[slot]={mega:o.mega};} drawControls(); };
          row.appendChild(b);
        }
      }
    }
    if (row.children.length) box.appendChild(row);
    // cambios
    const sws = opts.filter(o=>o.kind==='switch');
    if (sws.length) {
      const r2=document.createElement('div'); r2.className='row';
      r2.appendChild(Object.assign(document.createElement('span'),{textContent:'Cambiar',className:'lab'}));
      for (const o of sws) {
        const m = mine.find(x=>x.name===o.switchTo || x.name.startsWith(o.switchTo)) || Object.assign(monFromName(o.switchTo),{hpPct:100});
        const b=document.createElement('button'); b.className='btn sw'; b.disabled = BUSY || PICK[1-slot]?.switchTo===o.switchTo;
        if (pick && pick.choice===o.choice) b.classList.add('sel');
        b.appendChild(iconImg(m));
        b.insertAdjacentHTML('beforeend', `<span class="t"><span>${esc(m.name)}</span><span class="mini"><i style="width:${m.hpPct}%;background:${hpColor(m.hpPct)}"></i></span></span>`);
        b.onclick = () => { PICK[slot]=o; PEND[slot]=null; drawControls(); };
        r2.appendChild(b);
      }
      box.appendChild(r2);
    }
    c.appendChild(box);
  }
  const sum = document.createElement('div'); sum.id='summary';
  const ready = PICK[0] && PICK[1];
  const foes = liveFoes().map(m => m.name);
  const fakeOut = mine.some(m => m.active && m.firstTurn && (m.moves || []).some(x => x.id === 'fakeout'));
  const prompts = [`Antes de atacar, piensa: <b>¿qué hará ${esc(foes[0] || 'el rival')} este turno?</b>`,
    '<b>¿Quién se mueve primero?</b> Mira las velocidades antes de decidir.',
    '<b>¿Hace falta proteger a alguien,</b> o puedes atacar con los dos?',
    'Piensa en <b>su mejor jugada</b>, no sólo en la tuya.'];
  if (fakeOut) prompts.push('Tienes <b>Fake Out</b> este turno: ¿a quién le hace más daño que no se mueva?');
  if (foes[1]) prompts.push(`<b>¿A quién apuntas?</b> ${esc(foes[0])} y ${esc(foes[1])} no amenazan igual.`);
  sum.innerHTML = rooHTML(pickOf(prompts, POS.id), 'think', 40) +
    (ready ? `<div class="sumpick"><span class="lab">Tu jugada</span><b>${esc(jointLabel())}</b></div>` : '<div class="sumpick muted">Elige qué hace cada uno</div>');
  const bar=document.createElement('div'); bar.className='row';
  const go=document.createElement('button'); go.className='btn primary'; go.textContent='Confirmar · Intro'; go.disabled=!ready||BUSY; go.onclick=evaluate;
  const undo=document.createElement('button'); undo.className='btn'; undo.textContent='Deshacer'; undo.disabled=BUSY; undo.onclick=()=>{PICK=[null,null];PEND=[null,null];drawControls();};
  bar.append(go, undo); sum.appendChild(bar);
  sum.insertAdjacentHTML('beforeend', relojHTML());
  c.appendChild(sum);
}
/* aviso en el botón: Fake Out fuera del primer turno, Campo Psíquico, Armor Tail... */
function liveFoes(){ return POS.view.sides[1].pokemon.filter(m => m.active && m.slot !== null); }
function moveBadge(me, mv){
  const foes = liveFoes().length || 1;
  const blocked = mv.blocked || {}, weak = mv.weak || {};
  const nb = Object.keys(blocked).length, why = Object.values(blocked)[0];
  if (mv.stalling && me.stall)
    return `<span class="fo warn" title="Se protegió el turno anterior: repetir sólo sale el ${me.stallPct} % de las veces">${ic('alerta')} sale el ${me.stallPct} %</span>`;
  if (FIRST_TURN_MOVES.includes(mv.id) && !me.firstTurn)
    return '<span class="fo no" title="Sólo funciona el primer turno tras entrar">✗ fallará</span>';
  if (nb && nb >= foes) return `<span class="fo no" title="${esc(why)}: bloquea los movimientos con prioridad">✗ ${esc(why)}</span>`;
  if (nb) return `<span class="fo warn" title="Contra uno de los rivales falla por ${esc(why)}">${ic('alerta')} ${esc(why)}</span>`;
  if (Object.keys(weak).length >= foes) return `<span class="fo warn" title="${esc(Object.values(weak)[0])}">${ic('alerta')} ${esc(Object.values(weak)[0])}</span>`;
  if (FIRST_TURN_MOVES.includes(mv.id)) return '<span class="fo ok" title="Acaba de entrar: funciona este turno">✓ primer turno</span>';
  return '';
}
function findOpt(slot, move, target, mega){
  const o = POS.view.options[slot];
  return o.find(x=>x.kind==='move' && x.move===move && x.target===target && x.mega===mega) ||
         o.find(x=>x.kind==='move' && x.move===move && x.target===target);
}
function chooseMove(slot, move){
  const opts = POS.view.options[slot].filter(o=>o.kind==='move' && o.move===move);
  const mega = !!(PEND[slot]?.mega ?? PICK[slot]?.mega);
  const targets = [...new Set(opts.map(o=>o.target))];
  if (targets.length === 1) { PICK[slot] = findOpt(slot, move, targets[0], mega); PEND[slot]={mega}; }
  else { PICK[slot] = null; PEND[slot] = {move, mega}; }
  if (PICK[slot]?.mega && PICK[1-slot]?.mega) { PICK[1-slot] = findOpt(1-slot, PICK[1-slot].move, PICK[1-slot].target, false) || null; }
  drawControls();
}
function jointLabel(){ return [PICK[0],PICK[1]].map(p=>p.kind==='pass'?'—':p.label).join('  |  '); }
