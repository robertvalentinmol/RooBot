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
  if (!st || !st.n) return st && st.pendientes ? `🔁 <b>${st.pendientes}</b> por repasar` : 'sin respuestas aún';
  return `<b>${st.n}</b> respondidas · acierto <b>${st.acierto}%</b> (vel. ${st.velocidad ?? '–'}% · daño ${st.dano ?? '–'}% · orden ${st.orden ?? '–'}%) · racha <b>${st.racha}</b>` +
    (st.pendientes ? ` · 🔁 <b>${st.pendientes}</b> por repasar` : '');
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
  } catch(e){ box.innerHTML = `<div class="empty">⚠ ${esc(e.message)}</div>`; }
}
function drawQuiz(){
  const q = QZ, box = $('#quiz');
  $('#quizStats').innerHTML = quizStatsHTML(q.stats);
  box.innerHTML = '';
  const kinds = document.createElement('div'); kinds.className = 'qkinds';
  for (const [k, lab] of [['mix', 'Mixto'], ['speed', 'Velocidad'], ['damage', 'Daño'], ['orden', 'Orden de acción']]) {
    const b = document.createElement('button'); b.textContent = lab; b.className = QKIND === k ? 'on' : '';
    b.onclick = () => { QKIND = k; try { localStorage.setItem('vgclab.qkind', k); } catch(e){} newQuiz(); };
    kinds.appendChild(b);
  }
  kinds.insertAdjacentHTML('beforeend', `<span class="muted" style="font-size:12px">vs ${esc(q.rival || '')}${q.review ? ' · 🔁 repaso' : ''}</span>`);
  box.appendChild(kinds);
  const vs = document.createElement('div'); vs.className = 'qvs';
  if (q.type === 'orden' && q.pairs) {
    const col = (list, mine) => { const d = document.createElement('div'); d.className = 'qpair';
      d.insertAdjacentHTML('beforeend', `<div class="who">${mine ? 'Tus Pokémon en el campo' : 'Los suyos (hoja abierta, SP desconocidos)'}</div>`);
      for (const c of list) { const r = document.createElement('div'); r.className = 'qrow' + (mine ? ' mine' : '');
        r.appendChild(iconImg(c)); r.insertAdjacentHTML('beforeend', `<div><b>${esc(c.name)}</b><small>${natHTML(c)} · @ ${esc(c.item || 'sin objeto')} · ${esc(c.ability)}</small></div><span class="act">${esc(c.action)}</span>`);
        r.onmousemove = e => showTip(e, c, mine); r.onmouseleave = hideTip; d.appendChild(r); }
      return d; };
    vs.appendChild(col(q.pairs.mine, true)); vs.insertAdjacentHTML('beforeend', '<div class="vs">VS</div>'); vs.appendChild(col(q.pairs.theirs, false));
  } else {
    vs.appendChild(qMon(q.mine, q.mineName, true));
    vs.insertAdjacentHTML('beforeend', '<div class="vs">VS</div>');
    vs.appendChild(qMon(q.theirs, q.theirName, false));
  }
  box.appendChild(vs);
  if (q.context) box.insertAdjacentHTML('beforeend', `<span class="qctx">${esc(q.context)}${q.move ? ` · ${esc(q.move.name)} (${esc(q.move.type)}, ${esc(ES.cat[q.move.category] || q.move.category)})` : ''}</span>`);
  box.insertAdjacentHTML('beforeend', `<div class="qq">${esc(q.question)}</div>`);
  const opts = document.createElement('div'); opts.className = 'qopts';
  q.options.forEach((o, i) => {
    const b = document.createElement('button'); b.dataset.id = o.id;
    b.innerHTML = esc(o.label);
    b.onclick = () => answerQuiz(o.id);
    opts.appendChild(b);
  });
  box.appendChild(opts);
  box.insertAdjacentHTML('beforeend', '<div class="qfb" id="qfb"></div>');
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
    const extra = rv.dominada ? ' 🏆 Dominada: ya no volverá a salir.' : rv.guardada ? ' 📌 Guardada para repasarla mañana.' : rv.proximo ? ` Volverá en ${rv.proximo} día${rv.proximo > 1 ? 's' : ''}.` : '';
    $('#qfb').innerHTML = `<div class="rv ${r.correct ? 'ok' : 'bad'}">${r.timeout ? '⏰ <b>Tiempo agotado.</b>' : r.correct ? '✓ <b>¡Correcto!</b>' : '✗ <b>No.</b>'} (${(ms / 1000).toFixed(1)} s)${extra}</div>` +
      whyHTML(r.explanation, 'Explicación') + '<div class="qnext"><button class="btn primary" id="qnextBtn">Siguiente (Enter)</button></div>';
    $('#qnextBtn').onclick = () => (SESSION && SESSION.active) ? sessionNext() : newQuiz();
    sessionRecord({correct: !!r.correct});
    $('#quizStats').innerHTML = quizStatsHTML(r.stats);
    const L = $('#log');
    if (!L.dataset.quiz) { L.innerHTML = '<p class="turn">Velocidades y daños</p>'; L.dataset.quiz = '1'; }
    L.insertAdjacentHTML('beforeend', `<p>${r.correct ? '✓' : '✗'} <span class="dim">${QZ.type === 'speed' ? 'Vel.' : QZ.type === 'orden' ? 'Orden' : 'Daño'}:</span> ${QZ.type === 'orden' && QZ.pairs ? esc(QZ.pairs.mine.map(c => c.name).join(' + ')) + ' vs ' + esc(QZ.pairs.theirs.map(c => c.name).join(' + ')) : esc(QZ.mineName) + ' vs ' + esc(QZ.theirName)} <span class="dim">(${(ms/1000).toFixed(1)} s)</span></p>`);
    L.scrollTop = L.scrollHeight;
    loadHistory();
  } catch(e){ $('#qfb').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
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
