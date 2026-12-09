/* RooBot · ficha del equipo y hoja para el torneo. Los archivos de web/js se cargan en orden (ver index.html). */
/* ---------------- ficha del equipo (general) y hoja para el torneo ---------------- */
let PLAN = null, PLANPOLL = null, NOTESAVE = null;
function showPlanMode(on){
  $('#planCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard']) $(id).style.display = 'none';
}
async function enterPlan(){
  clearTimeout(RPPOLL);  showPlanMode(true);
  setStatus('');
  drawPlayerForm();
  if (PLAN && PLAN.team === $('#team').value) drawPlan(PLAN);
  else startPlan(false, true);
}
async function startPlan(refresh, onlyCached){
  clearTimeout(PLANPOLL);
  const team = $('#team').value;
  $('#planBody').innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Preparando la ficha…</div>';
  try {
    const r = await api('/api/ficha/start', {team, refresh: !!refresh});
    if (r.ready) { PLAN = r.ficha; drawPlan(PLAN); return; }
    const poll = async () => {
      try {
        const p = await api('/api/ficha/progress?id=' + r.id);
        if (p.ready) { PLAN = p.ficha; drawPlan(PLAN); setStatus('Ficha lista.'); return; }
        $('#planBody').innerHTML = `<div class="empty">Midiendo tu equipo contra ${PLAN_N} equipos del metajuego… ${Math.round(100 * p.done / (p.total || 1))} %<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div></div>`;
        PLANPOLL = setTimeout(poll, 1200);
      } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
    };
    poll();
  } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
}
const PLAN_N = 12;
const dmgTxt = p => p >= 100 ? 'KO' : `${p} %`;
const NAT_ES = {atk: 'Atq', def: 'Def', spa: 'AtE', spd: 'DfE', spe: 'Vel'};
function drawPlan(f){
  const b = $('#planBody'); b.innerHTML = '';
  let h = `<div class="pl-head"><h3>${esc(f.teamName)}</h3><span class="muted">medida contra ${f.rivales} equipos del metajuego · ${esc(f.fecha)}</span></div>`;
  // el equipo
  h += '<div class="pl-sec"><h4>Tu equipo</h4><div class="pl-cards">' + f.cards.map((c, i) => `<div class="pl-card"><div class="pl-ch" data-i="${i}"></div>
    <div class="pl-cl"><b>${esc(c.name)}</b><small>${esc(c.item || 'sin objeto')} · ${esc(c.ability)}</small>
    <small>${esc(c.nature || '')}${c.natureUp ? ` (+${NAT_ES[c.natureUp]} −${NAT_ES[c.natureDown]})` : ''}</small></div>
    <div class="pl-mv">${c.moves.map(m => `<span style="--tc:${TYPE_COLORS[m.type] || '#999'}">${esc(m.name)}</span>`).join('')}</div></div>`).join('') + '</div></div>';
  // leads
  h += '<div class="pl-grid"><div class="pl-sec"><h4>Leads recomendados</h4>' + (f.leads.length ? '<ol class="pl-leads">' + f.leads.map((l, i) =>
    `<li><b>${esc(l.label)}</b><small>atrás: ${esc(l.back)}</small><em>${i === 0 ? '★ ' : ''}buen turno 1 contra ${l.buenos} de ${l.total} equipos</em></li>`).join('') + '</ol>' : '<p class="muted">Sin datos.</p>') + '</div>';
  // amenazas
  h += '<div class="pl-sec"><h4>Cuidado con</h4>' + (f.amenazas.length ? '<ul class="pl-thr">' + f.amenazas.map(a =>
    `<li><b>${esc(a.foe)}</b>${a.meta ? ` <small class="muted">en el ${a.meta} % de los equipos</small>` : ''}
      <div>Pega fuerte a <b>${a.hits} de tus 6</b>${a.move ? ` (${esc(a.move)} a ${esc(a.target)}: ${dmgTxt(a.dmg)})` : ''}.</div>
      <div class="ans">Respuesta: <b>${esc(a.answer.mon)}</b>${a.answer.move ? ` con ${esc(a.answer.move)}` : ''} (${dmgTxt(a.answer.pct)})</div>
      <button class="btn sm noprint" data-threat="${esc(a.base || a.foe)}">Entrenar contra él ▸</button></li>`).join('') + '</ul>'
    : '<p class="muted">Ningún Pokémon frecuente amenaza a varios de los tuyos a la vez.</p>') + '</div></div>';
  // velocidades
  const sp = (f.speeds || []).slice(0, 16);
  h += '<div class="pl-sec"><h4>Velocidades <small class="muted">(las tuyas, exactas; las del rival, de mínimo a máximo)</small></h4><table class="pl-spd">' + sp.map(r =>
    `<tr class="${r.side === 'ours' ? 'o' : 't'}"><td>${esc(r.name)}${r.scarf ? ' <small>(Scarf)</small>' : ''}</td><td>${r.side === 'ours' ? `<b>${r.exact}</b>` : `${r.min}–${r.max}`}</td></tr>`).join('') + '</table></div>';
  h += `<div class="pl-sec"><h4>Mis notas</h4><textarea id="planNotes" placeholder="Tu plan con tus palabras: qué vigilar, qué hacer el turno 1, cómo cerrar…">${esc(f.notes || '')}</textarea><div class="muted noprint" id="notesState" style="font-size:11.5px;margin-top:4px"></div></div>`;
  b.innerHTML = h;
  b.querySelectorAll('.pl-ch').forEach(el => el.appendChild(iconImg(f.cards[+el.dataset.i])));
  b.querySelectorAll('[data-threat]').forEach(el => el.onclick = () => trainThreat(el.dataset.threat));
  $('#planNotes').oninput = () => {
    clearTimeout(NOTESAVE); $('#notesState').textContent = 'Guardando…';
    NOTESAVE = setTimeout(async () => {
      try { await api('/api/ficha/notes', {key: f.key, notes: $('#planNotes').value}); f.notes = $('#planNotes').value; $('#notesState').textContent = 'Guardado ✓'; }
      catch(e){ $('#notesState').textContent = '⚠ ' + e.message; }
    }, 700);
  };
}
/* datos del jugador para la hoja del torneo (se guardan en este navegador) */
const PLAYER_FIELDS = [['name', 'Nombre y apellidos'], ['trainer', 'Nombre en el juego'], ['teamname', 'Nº / nombre del equipo en el juego'],
  ['switch', 'Nombre del perfil de Switch'], ['pid', 'Player ID'], ['dob', 'Fecha de nacimiento (dd/mm/aaaa)'], ['support', 'Support ID']];
function playerData(){ try { return JSON.parse(localStorage.getItem('vgclab.jugador') || '{}'); } catch(e){ return {}; } }
function drawPlayerForm(){
  const d = playerData();
  $('#planPlayer').innerHTML = `<summary>Datos para la hoja del torneo</summary><div class="pl-form">` +
    PLAYER_FIELDS.map(([k, l]) => `<label>${l}<input data-k="${k}" value="${esc(d[k] || '')}"></label>`).join('') +
    `<label>División<select data-k="div">${['Masters', 'Seniors', 'Juniors'].map(x => `<option${(d.div || 'Masters') === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>`;
  for (const el of $('#planPlayer').querySelectorAll('[data-k]')) el.oninput = el.onchange = () => {
    const o = playerData(); o[el.dataset.k] = el.value; try { localStorage.setItem('vgclab.jugador', JSON.stringify(o)); } catch(e){}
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
  } catch(e){ setStatus('⚠ No pude preparar la hoja: ' + esc(e.message || e)); }
}
