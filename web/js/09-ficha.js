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
      } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
    };
    poll();
  } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">${ic('alerta')} ${esc(e.message)}</div>`; }
}
const PLAN_N = 12;
const dmgTxt = p => p >= 100 ? 'KO' : `${p} %`;
const NAT_ES = {atk: 'Atq', def: 'Def', spa: 'AtE', spd: 'DfE', spe: 'Vel'};
/* v55: la ficha, más visual y por pestañas (cabe sin bajar; al imprimir salen todas) */
let PLAN_TAB = 'equipo';
const bimg = (n, cls) => `<span class="bimg${cls ? ' ' + cls : ''}" data-mon="${esc(n)}"></span>`;
function drawPlan(f){
  const b = $('#planBody'); b.innerHTML = '';
  const tabs = [['equipo', 'Equipo'], ['leads', 'Leads'], ['amenazas', 'Cuidado con'], ['velocidades', 'Velocidades'], ['notas', 'Mis notas']];
  let h = `<div class="pl-head"><div class="pl-tit"><h3>${esc(f.teamName)}</h3><span class="muted">medida contra ${f.rivales} equipos del metajuego · ${esc(f.fecha)}</span></div>
    <div class="pl-strip">${f.cards.map(c => pkIcon(c.name)).join('')}</div></div>
    <div class="seg pl-tabs noprint">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${PLAN_TAB === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  // el equipo
  h += `<section class="pl-p" data-p="equipo"><div class="pl-cards2">${f.cards.map((c, i) => `<div class="pl-c2" style="--tc:${TYPE_COLORS[(c.types || [])[0]] || '#7a8bb5'}">
      <div class="pl-c2-sp" data-i="${i}"></div>
      <div class="pl-c2-tx"><b>${esc(c.name)}</b><div class="pl-ty">${(c.types || []).map(tipoPill).join('')}</div>
        <span class="pl-it">${itemIco(c.itemNum)}${esc(c.item || 'Sin objeto')}</span><small>${esc(c.ability)} · ${esc(c.nature || '')}${c.natureUp ? ` <em>+${NAT_ES[c.natureUp]} −${NAT_ES[c.natureDown]}</em>` : ''}</small></div>
      <div class="pl-mv2">${c.moves.map(m => `<span style="--tc:${TYPE_COLORS[m.type] || '#999'}"><i class="tyi">${typeIcon(m.type)}${typeImg(m.type)}</i>${esc(m.name)}</span>`).join('')}</div>
      ${statsCampeon(c, true, true)}</div>`).join('')}</div></section>`;
  // leads
  const nombres = t => String(t || '').split(/\s*(?:\+| y |,)\s*/).filter(Boolean);
  h += `<section class="pl-p" data-p="leads">` + (f.leads.length ? `<div class="pl-leads2">${f.leads.map((l, i) => {
      const pct = Math.round(100 * l.buenos / (l.total || 1));
      return `<div class="pl-ld${i === 0 ? ' top' : ''}"><span class="pl-rk">${i === 0 ? 'Mejor lead' : 'Opción ' + (i + 1)}</span>
        <div class="pl-ld-par">${nombres(l.label).map(n => `<div>${bimg(n)}<b>${esc(n)}</b></div>`).join('<span class="pl-mas">+</span>')}</div>
        <div class="pl-atras"><small>Atrás</small>${nombres(l.back).map(n => `<span>${pkIcon(n)}${esc(n)}</span>`).join('')}</div>
        <div class="pl-bar"><i style="width:${pct}%"></i></div><p><b>${l.buenos} de ${l.total}</b> equipos: buen turno 1</p></div>`;
    }).join('')}</div>` : '<p class="muted">Sin datos.</p>') + '</section>';
  // amenazas
  h += `<section class="pl-p" data-p="amenazas">` + (f.amenazas.length ? `<div class="pl-thr2">${f.amenazas.map(a => `<div class="pl-th">
      <div class="pl-th-foe">${bimg(a.foe)}<div><b>${esc(a.foe)}</b>${a.meta ? `<small>en el ${a.meta} % de los equipos</small><div class="pl-bar r"><i style="width:${a.meta}%"></i></div>` : ''}</div></div>
      <div class="pl-th-hit"><span class="pl-k">Pega fuerte a</span><b class="pl-big">${a.hits}<small>/6</small></b>${a.move ? `<span class="pl-gol">${esc(a.move)} → ${pkIcon(a.target)}<em class="${a.dmg >= 100 ? 'ko' : ''}">${dmgTxt(a.dmg)}</em></span>` : ''}</div>
      <div class="pl-th-ans"><span class="pl-k">Tu respuesta</span><span class="pl-gol">${pkIcon(a.answer.mon)}<b>${esc(a.answer.mon)}</b>${a.answer.move ? ` · ${esc(a.answer.move)}` : ''}<em class="ok">${dmgTxt(a.answer.pct)}</em></span></div>
    </div>`).join('')}</div>` : '<p class="muted">Ningún Pokémon frecuente amenaza a varios de los tuyos a la vez.</p>') + '</section>';
  // velocidades: una escala, los tuyos exactos (dorado) y los rivales de mínimo a máximo
  const sp = (f.speeds || []).slice(0, 18);
  const vals = sp.flatMap(r => r.side === 'ours' ? [r.exact] : [r.min, r.max]).filter(x => x != null);
  const lo = Math.max(0, Math.min(...vals) - 10), hi = Math.max(...vals) + 10, X = v => (100 * (v - lo) / (hi - lo || 1)).toFixed(2);
  h += `<section class="pl-p" data-p="velocidades"><p class="pl-nota">Los tuyos, con su velocidad exacta (en dorado). Los del rival, de mínimo a máximo según su inversión: si tu marca queda a la derecha de su barra, te mueves antes seguro.</p>
    <div class="pl-spd2">${sp.map(r => `<div class="pl-sr ${r.side === 'ours' ? 'o' : 't'}"><span class="pl-sn">${pkIcon(r.name)}<b>${esc(r.name)}</b>${r.scarf ? '<small>Scarf</small>' : ''}</span>
      <span class="pl-sb">${r.side === 'ours' ? `<i class="pt" style="left:${X(r.exact)}%"></i><em style="left:${X(r.exact)}%">${r.exact}</em>`
        : `<i class="rg" style="left:${X(r.min)}%;width:${(X(r.max) - X(r.min)).toFixed(2)}%"></i><em class="r" style="left:${X(r.max)}%">${r.min}–${r.max}</em>`}</span></div>`).join('')}</div></section>`;
  h += `<section class="pl-p" data-p="notas"><textarea id="planNotes" placeholder="Tu plan con tus palabras: qué vigilar, qué hacer el turno 1, cómo cerrar…">${esc(f.notes || '')}</textarea><div class="muted noprint" id="notesState" style="font-size:11.5px;margin-top:4px"></div></section>`;
  b.innerHTML = h;
  b.dataset.tab = PLAN_TAB;
  const ajusta = () => requestAnimationFrame(() => encajar(b.querySelector(`.pl-p[data-p="${PLAN_TAB}"]`), 90));
  for (const t of b.querySelectorAll('[data-tab]')) t.onclick = () => { PLAN_TAB = t.dataset.tab; b.dataset.tab = PLAN_TAB; for (const x of b.querySelectorAll('[data-tab]')) x.classList.toggle('on', x === t); ajusta(); };
  ajusta(); setTimeout(ajusta, 600);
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
  } catch(e){ setStatus(ic('alerta') + ' No pude preparar la hoja: ' + esc(e.message || e)); }
}
