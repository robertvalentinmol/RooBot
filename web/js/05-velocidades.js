/* RooBot · velocidades y daños, y atajos de teclado. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- entrenador de velocidades y daños ---------------- */
let QZ = null, QKIND = 'mix';
try { QKIND = localStorage.getItem('vgclab.qkind') || 'mix'; } catch(e){}
function showQuizMode(on){
  $('#quizCard').style.display = on ? 'block' : 'none';
  for (const id of ['#fieldCard', '#controlsCard']) $(id).style.display = on ? 'none' : '';
  if (on) { $('#resultCard').style.display = 'none'; $('#teambar').className = ''; }
}
function quizStatsHTML(st){
  if (!st || !st.n) return st && st.pendientes ? `${ic('repetir')} <b>${st.pendientes}</b> por repasar` : 'sin respuestas aún';
  return `<b>${st.n}</b> respondidas · acierto <b>${st.acierto}%</b> (vel. ${st.velocidad ?? '–'}% · daño ${st.dano ?? '–'}% · orden ${st.orden ?? '–'}%) · racha <b>${st.racha}</b>` +
    (st.pendientes ? ` · ${ic('repetir')} <b>${st.pendientes}</b> por repasar` : '');
}
function natHTML(c){
  const S = {atk:'Atq', def:'Def', spa:'AtE', spd:'DfE', spe:'Vel'};
  return esc(c.nature || '') + (c.natureUp ? ` <span class="u">+${S[c.natureUp]}</span> <span class="d">−${S[c.natureDown]}</span>` : '');
}
function qMon(c, name, mine){
  const d = document.createElement('div'); d.className = 'qmon' + (mine ? ' mine' : '');
  const sp = document.createElement('div'); sp.className = 'sp'; sp.appendChild(spriteImg(monFromName(name), false)); d.appendChild(sp);
  const S = {hp:'PS', atk:'Atq', def:'Def', spa:'AtE', spd:'DfE', spe:'Vel'};
  const sps = mine && c.sp ? Object.entries(c.sp).filter(([k, v]) => v).map(([k, v]) => `${v} ${S[k]}`).join(' / ') : '';
  d.insertAdjacentHTML('beforeend', `<div><div class="who">${mine ? 'Tu Pokémon' : 'Rival (hoja abierta)'}</div><b>${esc(name)}</b>
    <div class="l">${natHTML(c)} · @ ${esc(c.item || 'sin objeto')}<br>${esc(c.ability)}${mine ? `<br>SP: ${esc(sps || '—')}` : '<br><span style="color:var(--dim)">SP desconocidos</span>'}</div></div>`);
  d.onmousemove = e => showTip(e, Object.assign({}, c, {name}), mine); d.onmouseleave = hideTip;
  return d;
}
async function newQuiz(){
  showQuizMode(true);
  const box = $('#quiz');
  box.innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Preparando pregunta…</div>';
  try {
    QZ = await api('/api/quiz/next', {team: $('#team').value, rival: $('#rival').value, kind: QKIND});
    QZ.t0 = performance.now(); QZ.done = false;
    drawQuiz();
    setStatus('Responde con los botones o con las teclas 1, 2, 3.');
  } catch(e){ box.innerHTML = `<div class="empty">${ic('alerta')} ${esc(e.message)}</div>`; }
}
/* v55: la pregunta como una escena de combate: los dos Pokémon en el campo (con el fondo elegido), lo que pasa en medio
   (quién ataca a quién y con qué, o quién va antes) y, debajo, la pregunta con botones grandes. */
function qCtxChips(ctx){
  if (!ctx) return '';
  const M = [[/espacio raro|trick room/i, 'room'], [/viento af[ií]n|tailwind/i, 'vientoafin'], [/scarf|pañuelo/i, 'scarf'], [/par[aá]li/i, 'quickclaw'],
    [/sol\b|sun/i, 'sol'], [/lluvia|rain/i, 'lluvia'], [/arena|sand/i, 'arena'], [/nieve|snow/i, 'nieve']];
  return ctx.split(/\s*[·,;]\s*|\.\s+/).filter(Boolean).map(t => { const m = M.find(([r]) => r.test(t)); return `<span class="qa-chip">${m ? it(m[1], 'p') : ''}${esc(t.replace(/\.$/, ''))}</span>`; }).join('');
}
function qPlaca(c, name, mine){
  const S = {hp:'PS', atk:'Atq', def:'Def', spa:'AtE', spd:'DfE', spe:'Vel'};
  const sps = mine && c.sp ? Object.entries(c.sp).filter(([k, v]) => v).map(([k, v]) => `${v} ${S[k]}`).join(' · ') : '';
  return `<div class="qa-placa${mine ? ' mine' : ''}"><small>${mine ? 'Tu Pokémon' : 'Rival · hoja abierta'}</small><b>${esc(name)}</b>
    <div class="qa-ty">${(c.types || []).map(tipoPill).join('')}</div>
    <span class="qa-l">${itemIco(c.itemNum)}${esc(c.item || 'sin objeto')}</span><span class="qa-l">${esc(c.ability || '')}</span>
    <span class="qa-l">${natHTML(c)}</span><span class="qa-l dim">${mine ? 'SP: ' + esc(sps || '—') : 'SP desconocidos'}</span></div>`;
}
function qMove(mv){
  if (!mv) return '';
  const col = TYPE_COLORS[mv.type] || '#999';
  return `<span class="qa-mv" style="--tc:${col}"><i class="tyi">${typeIcon(mv.type)}${typeImg(mv.type)}</i><b>${esc(mv.name)}</b><small>${esc(TYPE_ES[mv.type] || mv.type)} · ${esc(ES.cat[mv.category] || mv.category)}</small></span>`;
}
function drawQuiz(){
  const q = QZ, box = $('#quiz');
  $('#quizStats').innerHTML = quizStatsHTML(q.stats);
  box.innerHTML = '';
  const kinds = document.createElement('div'); kinds.className = 'qkinds';
  const QK = [['mix', 'Mixto', 'De todo un poco', 'sesion'], ['speed', 'Velocidad', '¿Quién va antes?', 'quickclaw'], ['damage', 'Daño', '¿Le deja KO?', 'muscle'], ['orden', 'Orden de acción', 'Los cuatro del turno', 'room']];
  kinds.innerHTML = `<div class="qk-tabs">${QK.map(([k, lab, sub, ico]) => `<button data-k="${k}" class="${QKIND === k ? 'on' : ''}"><span class="qk-i">${k === 'mix' ? ic('repetir') : it(ico)}</span><span><b>${lab}</b><small>${sub}</small></span></button>`).join('')}</div>
    <span class="qk-vs">vs <b>${esc(q.rival || '')}</b>${q.review ? ' · repaso' : ''}</span>`;
  for (const b of kinds.querySelectorAll('[data-k]')) b.onclick = () => { QKIND = b.dataset.k; try { localStorage.setItem('vgclab.qkind', QKIND); } catch(e){} newQuiz(); };
  box.appendChild(kinds);
  const fondo = AJ.fondo && AJ.fondo !== 'vector' ? `url(${SD}fondos/${AJ.fondo})` : 'url(/img/fondo-campo.svg)';
  const tipo = q.type === 'orden' && q.pairs ? 'orden' : q.type;
  const ataca = /^atacas t/i.test(q.context || '');
  const tit = tipo === 'speed' ? '¿Quién se mueve antes?' : tipo === 'damage' ? '¿Le deja KO?' : '¿Quién actúa primero?';
  let escena;
  if (tipo === 'orden') {
    const fila = (L, mine) => L.map((c, i) => `<div class="qa-o${mine ? ' mine' : ''}"><span class="qa-sp" data-i="${i}" data-side="${mine ? 'm' : 't'}"></span>
      <b>${esc(c.name)}</b>${qMove({name: c.action, type: c.actionType || (c.types || [])[0], category: c.actionCat || ''}).replace(/<small>[^<]*<\/small>/, '')}</div>`).join('');
    escena = `<div class="qa-arena orden" style="--fondo:${fondo}"><div class="qa-lado mine">${fila(q.pairs.mine, true)}</div>
      <div class="qa-centro"><span class="qa-tit">${tit}</span>${qCtxChips(q.context)}</div><div class="qa-lado">${fila(q.pairs.theirs, false)}</div></div>`;
  } else {
    const centro = tipo === 'damage'
      ? `<span class="qa-tit">${tit}</span><div class="qa-flecha ${ataca ? 'der' : 'izq'}">${qMove(q.move)}<i></i></div><small class="qa-sub">${ataca ? 'Atacas tú' : 'Te ataca'} · de un golpe</small>`
      : `<span class="qa-tit">${tit}</span><div class="qa-vel"><i class="l"></i><b>VEL</b><i class="r"></i></div>${qCtxChips(q.context)}`;
    escena = `<div class="qa-arena" style="--fondo:${fondo}">
      <div class="qa-pk mine"><span class="qa-sp" data-side="m"></span>${qPlaca(q.mine, q.mineName, true)}</div>
      <div class="qa-centro">${centro}</div>
      <div class="qa-pk"><span class="qa-sp" data-side="t"></span>${qPlaca(q.theirs, q.theirName, false)}</div></div>`;
  }
  box.insertAdjacentHTML('beforeend', escena);
  // sprites grandes (HOME si se puede)
  for (const el of box.querySelectorAll('.qa-sp')) {
    const mine = el.dataset.side === 'm';
    const nombre = tipo === 'orden' ? q.pairs[mine ? 'mine' : 'theirs'][+el.dataset.i].name : (mine ? q.mineName : q.theirName);
    const m = monFromName(nombre); el.appendChild(homeImg(m, mine, () => spriteAnimado(m, false)));
  }
  box.insertAdjacentHTML('beforeend', `<div class="qq">${esc(q.question)}</div>`);
  const opts = document.createElement('div'); opts.className = 'qopts n' + q.options.length;
  q.options.forEach((o, i) => {
    const b = document.createElement('button'); b.dataset.id = o.id;
    b.innerHTML = `<kbd>${i + 1}</kbd><span>${esc(o.label)}</span>`;
    b.onclick = () => answerQuiz(o.id);
    opts.appendChild(b);
  });
  box.appendChild(opts);
  box.insertAdjacentHTML('beforeend', '<div class="qfb" id="qfb"></div>');
  for (const el of box.querySelectorAll('.qa-placa')) el.onmouseenter = null;
}
async function answerQuiz(choice, timeout){
  if (!QZ || QZ.done) return;
  QZ.done = true;  const ms = Math.round(performance.now() - QZ.t0);
  try {
    const r = await api('/api/quiz/answer', {id: QZ.id, choice, ms, timeout: !!timeout});
    for (const b of document.querySelectorAll('.qopts button')) {
      b.disabled = true;
      if (b.dataset.id === r.answer) b.classList.add('right');
      else if (b.dataset.id === choice) b.classList.add('wrong');
    }
    const rv = r.review || {};
    const extra = rv.dominada ? ` ${ic('trofeo')} Dominada: ya no volverá a salir.` : rv.guardada ? ` ${ic('chincheta')} Guardada para repasarla mañana.` : rv.proximo ? ` Volverá en ${rv.proximo} día${rv.proximo > 1 ? 's' : ''}.` : '';
    $('#qfb').innerHTML = `<div class="rv ${r.correct ? 'ok' : 'bad'}">${r.timeout ? `${ic('reloj')} <b>Tiempo agotado.</b>` : r.correct ? '✓ <b>¡Correcto!</b>' : '✗ <b>No.</b>'} (${(ms / 1000).toFixed(1)} s)${extra}</div>` +
      whyHTML(r.explanation, 'Explicación') + '<div class="qnext"><button class="btn primary" id="qnextBtn">Siguiente (Enter)</button></div>';
    $('#qnextBtn').onclick = () => (SESSION && SESSION.active) ? sessionNext() : newQuiz();
    sessionRecord({correct: !!r.correct});
    $('#quizStats').innerHTML = quizStatsHTML(r.stats);
    const L = $('#log');
    if (!L.dataset.quiz) { L.innerHTML = '<p class="turn">Velocidades y daños</p>'; L.dataset.quiz = '1'; }
    L.insertAdjacentHTML('beforeend', `<p>${r.correct ? '✓' : '✗'} <span class="dim">${QZ.type === 'speed' ? 'Vel.' : QZ.type === 'orden' ? 'Orden' : 'Daño'}:</span> ${QZ.type === 'orden' && QZ.pairs ? esc(QZ.pairs.mine.map(c => c.name).join(' + ')) + ' vs ' + esc(QZ.pairs.theirs.map(c => c.name).join(' + ')) : esc(QZ.mineName) + ' vs ' + esc(QZ.theirName)} <span class="dim">(${(ms/1000).toFixed(1)} s)</span></p>`);
    L.scrollTop = L.scrollHeight;
    loadHistory();
  } catch(e){ $('#qfb').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}
document.addEventListener('keydown', e => {
  if (!QZ || $('#quizCard').style.display === 'none' || e.target.tagName === 'SELECT') return;
  if (!QZ.done && ['1','2','3','4','5'].includes(e.key)) { const o = QZ.options[+e.key - 1]; if (o) answerQuiz(o.id); }
  else if (QZ.done && e.key === 'Enter') { e.preventDefault(); (SESSION && SESSION.active) ? sessionNext() : newQuiz(); }
});

/* ---------------- teclado: responder rápido como en torneo ---------------- */
function kbSlot(){ for (const s of [0, 1]) if (!PICK[s]) return s; return null; }
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase();
  // team preview: 1-6 elige en orden, Retroceso deshace, Intro confirma
  const tpOn = $('#tp').classList.contains('on');
  if (tpOn && TP && !TP.result && !BUSY) {
    if (/^[1-6]$/.test(key)) { toggleTP(+key - 1); e.preventDefault(); return; }
    if (key === 'backspace') { TP.sel.pop(); drawTP(); drawTPControls(); e.preventDefault(); return; }
    if (key === 'enter' && TP.sel.length === 4) { evaluateTP(); e.preventDefault(); return; }
    return;
  }
  // con el veredicto a la vista, Intro pasa a la siguiente
  if (key === 'enter' && !BUSY && $('#resultCard').style.display === 'block' && document.querySelector('#result [data-next]') && !e.target.closest('input,textarea,select,button')) {
    e.preventDefault(); $('#newBtn').click(); return;
  }
  if (!POS || BUSY || $('#controlsCard').style.display === 'none' || $('#result').style.display === 'block' && $('#resultCard').style.display === 'block') return;
  const slot = kbSlot();
  const me = slot === null ? null : POS.view.sides[0].pokemon.find(m => m.active && m.slot === slot);
  if (/^[1-4]$/.test(key) && me) {
    const mv = me.moves[+key - 1];
    if (mv && POS.view.options[slot].some(o => o.kind === 'move' && o.move === mv.id)) chooseMove(slot, mv.id);
    e.preventDefault(); return;
  }
  if ((key === 'q' || key === 'w' || key === 'a') && slot !== null && PEND[slot]?.move) {
    const t = key === 'q' ? 1 : key === 'w' ? 2 : -(2 - slot);
    const o = findOpt(slot, PEND[slot].move, t, !!PEND[slot].mega) || (key === 'a' ? findOpt(slot, PEND[slot].move, -(slot + 1), !!PEND[slot].mega) : null);
    if (o) { PICK[slot] = o; PEND[slot] = {mega: o.mega}; drawControls(); }
    e.preventDefault(); return;
  }
  if (key === 'm' && slot !== null && POS.view.options[slot].some(o => o.mega) && !PICK[1 - slot]?.mega) {
    PEND[slot] = Object.assign({}, PEND[slot] || {}, {mega: !(PEND[slot]?.mega)}); drawControls(); e.preventDefault(); return;
  }
  if (/^[5-8]$/.test(key) && slot !== null) {
    const sws = POS.view.options[slot].filter(o => o.kind === 'switch');
    const o = sws[+key - 5]; if (o && PICK[1 - slot]?.switchTo !== o.switchTo) { PICK[slot] = o; PEND[slot] = null; drawControls(); }
    e.preventDefault(); return;
  }
  if (key === 'backspace') { PICK = [null, null]; PEND = [null, null]; drawControls(); e.preventDefault(); return; }
  if (key === 'enter' && PICK[0] && PICK[1]) { e.preventDefault(); evaluate(); }
});
