const SD = '/sprites/';   // los sirve la app: de web/sprites o, si falta, bajándolo de Showdown
const TYPE_COLORS = {Normal:'#c6c6a7',Fire:'#f5ac78',Water:'#9db7f5',Electric:'#fae078',Grass:'#a7db8d',Ice:'#bce6e6',
  Fighting:'#d67873',Poison:'#c183c1',Ground:'#ebd69d',Flying:'#c6b7f5',Psychic:'#fa92b2',Bug:'#c6d16e',Rock:'#d1c17d',
  Ghost:'#a292bc',Dragon:'#a27dfa',Dark:'#a29288',Steel:'#d1d1e0',Fairy:'#f4bdc9',Stellar:'#7ec6d8','???':'#9dc1b7'};
const ES = {weather:{'Sunny Day':'Sol','SunnyDay':'Sol','Rain Dance':'Lluvia','RainDance':'Lluvia','Sandstorm':'Tormenta de arena','Snowscape':'Nieve','Snow':'Nieve','Desolate Land':'Sol extremo','DesolateLand':'Sol extremo','Primordial Sea':'Lluvia extrema','PrimordialSea':'Lluvia extrema'},
  terrain:{'Grassy Terrain':'Campo de Hierba','Electric Terrain':'Campo Eléctrico','Psychic Terrain':'Campo Psíquico','Misty Terrain':'Campo de Niebla'},
  cond:{tailwind:'Viento Afín',reflect:'Reflejo',lightscreen:'Pantalla de Luz',auroraveil:'Velo Aurora',safeguard:'Velo Sagrado'},
  status:{par:'PAR',brn:'QUE',slp:'DOR',frz:'CON',psn:'ENV',tox:'ENV+'},
  boost:{atk:'Atq',def:'Def',spa:'AtEsp',spd:'DefEsp',spe:'Vel',accuracy:'Prec',evasion:'Eva'},
  cat:{Physical:'Físico',Special:'Especial',Status:'Estado'},
  kind:{lead:'Lead',medio:'Medio juego',final:'Final',partida:'Partida'}};
const TYPE_ES = {Normal:'Normal',Fire:'Fuego',Water:'Agua',Electric:'Eléctrico',Grass:'Planta',Ice:'Hielo',Fighting:'Lucha',Poison:'Veneno',
  Ground:'Tierra',Flying:'Volador',Psychic:'Psíquico',Bug:'Bicho',Rock:'Roca',Ghost:'Fantasma',Dragon:'Dragón',Dark:'Siniestro',Steel:'Acero',Fairy:'Hada',Stellar:'Astral'};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const toID = s => String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function spriteIdFromName(name){ const i=name.indexOf('-'); if(i<0) return toID(name); return toID(name.slice(0,i))+'-'+toID(name.slice(i+1)); }
const monFromName = name => ({name, spriteid:spriteIdFromName(name), baseSpriteid:toID(name.split('-')[0])});

let POS = null, PICK = [null, null], PEND = [null, null], BUSY = false;
const APP_VERSION = '37';
const OPT = {realistic: true};   // siempre como en torneo: del rival, sólo su hoja abierta
const FIRST_TURN_MOVES = ['fakeout', 'firstimpression', 'matblock'];

async function api(path, body){
  const r = await fetch(path, body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {});
  const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j;
}

/* ---------------- escenario: se escala para llenar el ancho ---------------- */
function fitStage(){
  const w = $('#field').clientWidth, k = w / 640;
  $('#stage').style.transform = `scale(${k})`;
  $('#field').style.height = Math.round(381 * k) + 'px';
}
new ResizeObserver(fitStage).observe($('#field'));
/* pantallas grandes: el banquillo (tu equipo y la hoja del rival) va a la columna derecha */
const WIDE = matchMedia('(min-width:1700px) and (min-height:950px)');
function placeBench(){
  const tb = $('#teambar'), side = document.querySelector('main>aside');
  document.body.classList.toggle('wide', WIDE.matches);
  if (WIDE.matches && tb.parentElement !== side) side.prepend(tb);
  else if (!WIDE.matches && tb.parentElement !== $('#fieldCard')) $('#fieldCard').appendChild(tb);
}
WIDE.addEventListener('change', placeBench); placeBench();

/* ---------------- RooBot, el profesor ---------------- */
const ROO_IMG = '/img/roobot-192.png';
const ROO_MARK = {good: '✓', ok: '?', bad: '✗', tip: '!', think: '…'};
function rooHTML(text, mood = 'think', size = 56){
  return `<div class="roo m-${mood}"><span class="roo-av" style="--s:${size}px"><img src="${ROO_IMG}" alt="RooBot"><i aria-hidden="true">${ROO_MARK[mood] || ''}</i></span><div class="roo-b">${text}</div></div>`;
}
const pickOf = (arr, seed) => arr[Math.abs([...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % arr.length];
/* iconos de tipo (dibujos propios, sencillos) */
const TYPE_ICON = {
  Normal: '<circle cx="12" cy="12" r="7"/>',
  Fire: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-4 5-4 7-2-1-3-3-3-3-1 2-2 4-2 7 0 5 3 8 7 8z"/>',
  Water: '<path d="M12 3c4 5 7 9 7 12a7 7 0 0 1-14 0c0-3 3-7 7-12z"/>',
  Grass: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15zm0 0 8-8"/>',
  Electric: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  Ice: '<path d="M11 2h2v20h-2zM2 11h20v2H2zM4.9 6.3l1.4-1.4 12.8 12.8-1.4 1.4zM17.7 4.9l1.4 1.4L6.3 19.1l-1.4-1.4z"/>',
  Fighting: '<rect x="5" y="7" width="14" height="12" rx="3"/><rect x="6" y="3" width="12" height="5" rx="2"/>',
  Poison: '<circle cx="10" cy="14" r="6"/><circle cx="17" cy="7" r="3"/><circle cx="18" cy="15" r="2"/>',
  Ground: '<path d="M2 20 9 7l4 7 3-4 6 10z"/>',
  Flying: '<path d="M3 15c5 0 9-3 11-9 1 4 0 7-2 9 3 0 6-2 9-5-1 6-6 10-12 10-3 0-5-2-6-5z"/>',
  Psychic: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" fill-rule="evenodd"/>',
  Bug: '<ellipse cx="12" cy="14" rx="5" ry="7"/><path d="M9 5 7 2M15 5l2-3" stroke="#0b111c" stroke-width="2" fill="none"/>',
  Rock: '<path d="M7 4h9l5 6-3 10H6L3 11z"/>',
  Ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-3-2-2 2-2-2-2 2-2-2z"/>',
  Dragon: '<path d="M3 6h7l2 5 2-5h7l-9 15z"/>',
  Dark: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>',
  Steel: '<path d="M12 2l8.7 5v10L12 22l-8.7-5V7zm0 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill-rule="evenodd"/>',
  Fairy: '<path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/>',
};
function typeIcon(t){ return `<svg viewBox="0 0 24 24" aria-hidden="true">${TYPE_ICON[t] || TYPE_ICON.Normal}</svg>`; }
function confetti(){
  const box = document.createElement('div'); box.className = 'confeti'; box.setAttribute('aria-hidden', 'true');
  const cols = ['#ffcb3d', '#4f8cff', '#3ccf6a', '#ff5a5a', '#a06bff', '#f08a3c'];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('i');
    c.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * .6}s;` +
      `animation-duration:${1.8 + Math.random() * 1.4}s;transform:rotate(${Math.random() * 360}deg)`;
    box.appendChild(c);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 4000);
}
function countUp(el, to, ms = 700){
  if (!el || !isFinite(to)) return;
  const from = Math.max(0, to - Math.min(120, Math.abs(to) * .08)), t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

function overlay(html){ const o=$('#overlay'); if (html===null) { o.classList.add('hide'); return; } o.querySelector('.ov').innerHTML=html; o.classList.remove('hide'); }

/* ---------------- sprites con alternativas ---------------- */
function spriteImg(m, back){
  const id = m.spriteid, base = m.baseSpriteid || id;
  const list = back
    ? [`ani-back/${id}.gif`,`gen5-back/${id}.png`,`ani-back/${base}.gif`,`gen5-back/${base}.png`]
    : [`ani/${id}.gif`,`gen5/${id}.png`,`dex/${id}.png`,`ani/${base}.gif`,`gen5/${base}.png`,`dex/${base}.png`];
  const fronts = [`ani/${id}.gif`,`gen5/${id}.png`,`dex/${id}.png`,`ani/${base}.gif`,`gen5/${base}.png`];
  const img = new Image(); let k = 0, phase = back ? 'back' : 'front';
  img.alt = m.name; img.draggable = false;
  img.onerror = () => {
    k++;
    if (phase === 'back' && k >= list.length) { phase = 'mirror'; k = 0; img.style.transform = 'scaleX(-1)'; }
    const arr = phase === 'mirror' ? fronts : list;
    if (k < arr.length) img.src = SD + arr[k];
    else { const ph = document.createElement('div'); ph.className='ph'; ph.textContent = m.name; img.replaceWith(ph); }
  };
  img.src = SD + list[0];
  return img;
}
function iconImg(m){ // mini para botones de cambio y previsualización
  const img = new Image(); const ids=[`gen5/${m.spriteid}.png`,`dex/${m.spriteid}.png`,`gen5/${m.baseSpriteid}.png`,`ani/${m.spriteid}.gif`]; let k=0;
  img.onerror=()=>{k++; if(k<ids.length) img.src=SD+ids[k]; else img.style.visibility='hidden';};
  img.src=SD+ids[0]; img.alt=m.name; img.draggable=false; return img;
}

/* ---------------- dibujo del campo ---------------- */
function hpColor(p){ return p>50?'var(--hp-g)':p>20?'var(--hp-y)':'var(--hp-r)'; }
function statHTML(m, mine){
  const tags = [];
  if (m.status) tags.push(`<span class="tag st-${m.status}">${ES.status[m.status]||m.status}</span>`);
  for (const [k,v] of Object.entries(m.boosts||{})) tags.push(`<span class="tag ${v>0?'up':'down'}">${v>0?'+':''}${v} ${ES.boost[k]||k}</span>`);
  if (m.isMega) tags.push('<span class="tag mega">MEGA</span>');
  if (m.firstTurn) tags.push('<span class="tag new" title="Acaba de entrar: Fake Out funciona este turno">⚡ Recién salido</span>');
  if (m.psyProtected) tags.push('<span class="tag psy" title="En el suelo con Campo Psíquico: inmune a Fake Out y a los movimientos con prioridad">🛡 Prioridad</span>');
  else if (m.prioShield) tags.push(`<span class="tag psy" title="${esc(m.prioShield)} en su bando: inmune a Fake Out y a la prioridad">🛡 ${esc(m.prioShield)}</span>`);
  const hpTxt = mine && m.maxhp ? `${m.hp}/${m.maxhp}` : `${m.hpPct}%`;
  return `<div class="nm"><span class="name">${esc(m.name)}</span><small>Nv.50</small></div>
    <div class="bar"><i style="width:${m.hpPct}%;background-color:${hpColor(m.hpPct)}"></i></div>
    <div class="tags"><span class="hpt">${hpTxt}</span>${tags.join('')}</div>`;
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
  stage.classList.toggle('fx-tw0', !!(v.sides[0].conditions || {}).tailwind); stage.classList.toggle('fx-tw1', !!(v.sides[1].conditions || {}).tailwind);
  if (f.weather) info.push(['w', `${ES.weather[f.weather]||f.weather} · ${f.weatherTurns} t`]);
  if (f.terrain) info.push(['w', `${ES.terrain[f.terrain]||f.terrain} · ${f.terrainTurns} t`]);
  if (f.trickroom) info.push(['w', `Espacio Raro · ${f.trickroom} t`]);
  for (const [s, who] of [[0,'tuyo'],[1,'rival']]) for (const [c,t] of Object.entries(v.sides[s].conditions||{})) info.push(['', `${ES.cond[c]||c} ${who} · ${t} t`]);
  if (v.sides[0].megaUsed) info.push(['', 'Tu Mega ya usada']); if (v.sides[1].megaUsed) info.push(['', 'Mega rival ya usada']);
  $('#fieldinfo').innerHTML = info.map(([c,x])=>`<span class="${c}">${esc(x)}</span>`).join('');
  const rv = POS.rival.length > 34 ? POS.rival.slice(0, 32) + '…' : POS.rival;
  $('#kindbadge').textContent = `${POS.focus ? '🎯 ' + POS.focus.label + ' · ' : ''}${POS.review ? '🔁 ' : ''}${ES.kind[POS.kind]||POS.kind} · turno ${POS.turn} · vs ${rv}${POS.realistic ? ' · realista' : ''}`; $('#kindbadge').title = POS.rival;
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
function showTip(e, m, mine){
  const t = $('#tip');
  const types = (m.types||[]).map(x=>`<img src="${SD}types/${x}.png" alt="${x}" onerror="this.replaceWith('${x} ')">`).join('');
  let h = `<b>${esc(m.name)}</b><span class="types">${types}</span><br>`;
  h += `<span class="k">Habilidad:</span> ${esc(m.ability||'?')}<br><span class="k">Objeto:</span> ${esc(m.item||'—')}<br>`;
  if (m.psyProtected) h += `<span style="color:#ff8fd0">En el suelo con Campo Psíquico: inmune a Fake Out y a la prioridad</span><br>`;
  else if (m.prioShield) h += `<span style="color:#ff8fd0">${esc(m.prioShield)} en su bando: inmune a Fake Out y a la prioridad</span><br>`;
  if (m.firstTurn) h += `<span style="color:#5fe0c9">Acaba de entrar: Fake Out funciona este turno</span><br>`;
  else if (m.active && (m.moves||[]).some(x=>FIRST_TURN_MOVES.includes(x.id))) h += `<span class="k">Lleva más de un turno en el campo: Fake Out fallaría</span><br>`;
  if (m.mega) h += `<span class="k">Mega:</span> ${esc(m.mega.name)} · ${esc(m.mega.ability)} · Vel base ${m.mega.baseSpe}<br>`;
  if (mine && m.stats) {
    const s=m.stats; h += `<span class="k">Stats:</span> ${s.hp} PS · ${s.atk} Atq · ${s.def} Def · ${s.spa} AtE · ${s.spd} DfE · <b style="font-size:12px;color:var(--gold)">${s.spe} Vel</b><br>`;
    h += `<span class="k">Naturaleza:</span> ${esc(m.nature)}<br>`;
  } else h += (m.nature ? `<span class="k">Naturaleza:</span> ${esc(m.nature)}<br>` : '') + `<span class="k">Velocidad base:</span> <b style="font-size:12px;color:var(--gold)">${m.baseSpe}</b> <span class="k">(sus SP no se ven en la hoja)</span><br>`;
  h += '<div class="mvl">' + (m.moves||[]).map(x=>`<span style="background:${TYPE_COLORS[x.type]||'#ccc'}">${esc(x.name)}</span>`).join('') + '</div>';
  t.innerHTML = h; t.style.display='block';
  const r = t.getBoundingClientRect();
  t.style.left = Math.min(e.clientX+16, innerWidth-r.width-10)+'px';
  t.style.top = Math.min(e.clientY+16, innerHeight-r.height-10)+'px';
}
function hideTip(){ $('#tip').style.display='none'; }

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
    const grid = document.createElement('div'); grid.className='moves';
    const megaAllowed = opts.some(o=>o.mega);
    const megaOn = PEND[slot]?.mega ?? (pick?.mega || false);
    for (const mv of me.moves) {
      const ok = opts.some(o=>o.kind==='move' && o.move===mv.id);
      const b = document.createElement('button'); b.className='mv'; b.disabled=!ok || BUSY;
      const col = TYPE_COLORS[mv.type]||'#ddd';
      b.style.setProperty('--tc', col);
      const sel = (PEND[slot]?.move===mv.id) || (pick && pick.move===mv.id);
      if (sel) b.classList.add('sel');
      const info = [mv.basePower ? `${mv.basePower}` : '', mv.priority ? `prio ${mv.priority>0?'+':''}${mv.priority}` : ''].filter(Boolean).join(' · ');
      b.innerHTML = `<span class="tyi">${typeIcon(mv.type)}</span><div class="n">${esc(mv.name)}</div><div class="s">
        <span class="ty">${esc(TYPE_ES[mv.type] || mv.type)}</span><span>${esc(ES.cat[mv.category] || mv.category)}</span>
        ${info ? `<span>${info}</span>` : ''}<span class="pp">${mv.pp}/${mv.maxpp}</span></div>`;
      b.title = mv.desc || '';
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
    (ready ? `<div class="sumpick"><span class="lab">Tu jugada</span><b>${esc(jointLabel())}</b></div>` : '<div class="sumpick muted">Elige la acción de cada Pokémon (y el objetivo si te lo pide).</div>');
  const bar=document.createElement('div'); bar.className='row';
  const go=document.createElement('button'); go.className='btn primary'; go.textContent='Confirmar · Intro'; go.disabled=!ready||BUSY; go.onclick=evaluate;
  const undo=document.createElement('button'); undo.className='btn'; undo.textContent='Deshacer'; undo.disabled=BUSY; undo.onclick=()=>{PICK=[null,null];PEND=[null,null];drawControls();};
  bar.append(go, undo); sum.appendChild(bar); c.appendChild(sum);
}
/* aviso en el botón: Fake Out fuera del primer turno, Campo Psíquico, Armor Tail... */
function liveFoes(){ return POS.view.sides[1].pokemon.filter(m => m.active && m.slot !== null); }
function moveBadge(me, mv){
  const foes = liveFoes().length || 1;
  const blocked = mv.blocked || {}, weak = mv.weak || {};
  const nb = Object.keys(blocked).length, why = Object.values(blocked)[0];
  if (FIRST_TURN_MOVES.includes(mv.id) && !me.firstTurn)
    return '<span class="fo no" title="Sólo funciona el primer turno tras entrar">✗ fallará</span>';
  if (nb && nb >= foes) return `<span class="fo no" title="${esc(why)}: bloquea los movimientos con prioridad">✗ ${esc(why)}</span>`;
  if (nb) return `<span class="fo warn" title="Contra uno de los rivales falla por ${esc(why)}">⚠ ${esc(why)}</span>`;
  if (Object.keys(weak).length >= foes) return `<span class="fo warn" title="${esc(Object.values(weak)[0])}">⚠ ${esc(Object.values(weak)[0])}</span>`;
  if (FIRST_TURN_MOVES.includes(mv.id)) return '<span class="fo ok" title="Acaba de entrar: funciona este turno">✓ primer turno</span>';
  return '';
}
function tint(hex, f){ const n=parseInt(hex.slice(1),16); const g=x=>Math.max(0,Math.min(255,Math.round(f>1? x+(255-x)*(f-1)*2.2 : x*f))); return `rgb(${g(n>>16)},${g((n>>8)&255)},${g(n&255)})`; }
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

/* ---------------- flujo ---------------- */
function setStatus(html, spin){ $('#status').innerHTML = (spin?'<span class="spin"></span>':'<span class="arrow">▸</span>') + `<span>${html}</span>`; }
const MODES = {
  inicio:  {t: 'Entrenar', d: 'Tu sesión de hoy y cómo vas.'},
  sesion:  {t: 'Entrenar', d: 'Sesión de hoy: tus errores pendientes, posiciones críticas, un team preview y velocidades.', b: 'Siguiente ▸'},
  progreso: {t: 'Mi progreso', d: 'Tu punto débil, tu rating y cómo vas en cada tipo de decisión.', b: 'Actualizar'},
  mixto:   {t: 'Posiciones', d: 'Posiciones de cualquier fase en las que equivocarse cuesta. Elige la jugada de tus dos Pokémon.', b: 'Nueva posición'},
  lead:    {t: 'Posiciones', d: 'Turno 1 justo después del team preview: qué hacen tus dos leads.', b: 'Nueva posición'},
  medio:   {t: 'Posiciones', d: 'Un turno del medio de la partida en el que equivocarse cuesta.', b: 'Nueva posición'},
  final:   {t: 'Posiciones', d: 'Quedan 2 o menos por bando: la app juega la partida hasta el final y te dice cuánto ganas con cada jugada.', b: 'Nueva posición'},
  preview: {t: 'Team preview', d: 'Ves los 6 de cada lado y eliges tus 4 y tu lead. Verás qué amenazas suyas deja sin respuesta tu selección.', b: 'Nuevo team preview'},
  repaso:  {t: 'Repasar errores', d: 'Vuelven las posiciones que fallaste, sin decirte qué elegiste.', b: 'Siguiente error'},
  focus:   {t: 'Mi punto débil', d: 'Posiciones en las que importa la categoría que estás entrenando.', b: 'Nueva posición'},
  quiz:    {t: 'Velocidades y daños', d: 'Preguntas rápidas: quién se mueve antes, si te deja KO y el orden de acción con prioridad, Espacio Raro, Viento Afín y parálisis. Con el rango real de SP del rival.', b: 'Nueva pregunta'},
  replay:  {t: 'Analizar partida', d: 'Pega una repetición tuya y revisa cada turno: qué jugaste y qué era mejor. Tus errores pasan a «Repasar errores» y a tu punto débil.', b: 'Abrir el analizador'},
  revision: {t: 'Revisar la app', d: 'Jugadas de jugadores de 1500+ que la app marca como error. Tú decides quién tiene razón: así sabemos su precisión real.', b: 'Siguiente desacuerdo'},
  plan:    {t: 'Fichas de plan', d: 'Tu plan contra un rival concreto: leads, amenazas, respuestas y velocidades.', b: 'Abrir fichas'},
};
const PHASES = ['mixto', 'lead', 'medio', 'final'];
let PHASE = 'mixto';
try { const p = localStorage.getItem('vgclab.fase'); if (PHASES.includes(p)) PHASE = p; } catch(e){}
const NAV_OF = {mixto: 'posiciones', lead: 'posiciones', medio: 'posiciones', final: 'posiciones', focus: 'progreso',
  sesion: 'inicio', critica: 'posiciones', weak: 'progreso', revision: 'progreso'};
function goNav(k, phase){
  if (SESSION && SESSION.active && k !== 'sesion') SESSION.awaiting = false;   // fuera de la sesión: no cuenta
  if (k === 'inicio') return showHome();
  leaveHome();
  if (k === 'sesion' && SESSION && SESSION.active) { sessionNext(); return; }
  if (k === 'weak') k = 'progreso';          // «Mi punto débil» está ahora dentro de «Mi progreso»
  if (k === 'critica') k = 'posiciones';     // todas las posiciones son ya decisiones críticas
  if (phase) { PHASE = phase; try { localStorage.setItem('vgclab.fase', PHASE); } catch(e){} }
  $('#kind').value = k === 'posiciones' ? PHASE : k; newExercise();
}
function leaveHome(){
  if (!document.body.classList.contains('home')) return;
  document.body.classList.remove('home'); $('#homeCard').style.display = 'none'; showProgress(false);
}
function markNav(kind){
  const m = MODES[kind] || MODES.mixto;
  const nav = NAV_OF[kind] || kind;
  for (const b of document.querySelectorAll('#rail .nav')) b.classList.toggle('on', b.dataset.kind === nav);
  if (document.querySelector('#navMore .nav.on')) $('#navMore').open = true;
  const isPos = PHASES.includes(kind);
  $('#phaseCtrl').hidden = !isPos;
  if (isPos) for (const b of document.querySelectorAll('#phaseSeg .tgl')) b.classList.toggle('on', b.dataset.ph === kind);
  $('#modeTitle').textContent = m.t; $('#modeDesc').textContent = m.d;
  if (m.b) $('#newBtn').textContent = m.b;
}
/* panel derecho: registro y hojas de equipo en pestañas */
let PANE = 'log';
function showPane(p){
  PANE = p;
  $('#paneLog').classList.toggle('on', p === 'log'); $('#paneSheet').classList.toggle('on', p === 'sheet');
  $('#tabLog').classList.toggle('on', p === 'log');
  if (p === 'log') $('#tabLog').classList.remove('unread');
  drawSheet();
}
let NAV_WAIT = null;
async function newExercise(){
  if (BUSY) {
    // aún está calculando lo anterior: en vez de ignorar el clic, se hace en cuanto acabe
    clearTimeout(NAV_WAIT);
    setStatus('Un momento: termino lo que estaba calculando y voy…', true);
    NAV_WAIT = setTimeout(newExercise, 400);
    return;
  }
  clearTimeout(NAV_WAIT);
  leaveHome();
  markNav($('#kind').value);
  clearTimeout(POLL);
  const kind = $('#kind').value;
  if (kind === 'quiz') { showReplayMode(false); showPlanMode(false); showProgress(false); return newQuiz(); }
  if (kind === 'replay') { showPlanMode(false); showProgress(false); return enterReplay(); }
  if (kind === 'plan') { showProgress(false); return enterPlan(); }
  if (kind === 'progreso') return enterProgress();
  if (kind === 'revision') { showQuizMode(false); showReplayMode(false); showPlanMode(false); showProgress(false); return nextRevision(); }
  if (kind === 'sesion') return enterSession();
  showProgress(false);
  showPlanMode(false);
  showQuizMode(false); showReplayMode(false); delete $('#log').dataset.quiz;
  if (kind === 'preview') return newPreview();
  BUSY = true; $('#newBtn').disabled = true;
  const repaso = kind === 'repaso';
  setStatus(repaso ? 'Buscando un error para repasar…' : kind === 'focus' ? 'Buscando una posición en la que importe lo que quieres entrenar…' : 'Buscando una posición en la que equivocarse cueste (la siguiente ya se prepara sola)…', true);
  overlay(repaso ? '<div class="ball spin"></div><b>Recuperando un error…</b><p>Te lo planteo otra vez, sin decirte qué elegiste.</p>'
                 : '<div class="ball spin"></div><b>Preparando el combate…</b><p>Jugando partidas internas hasta dar con una posición en la que equivocarse cueste.</p>');
  $('#resultCard').style.display='none';
  try {
    const k2 = kind === 'focus' ? (FOCUS ? 'focus:' + FOCUS : 'focus') : kind;
    if (kind === 'focus') { setStatus('Buscando una posición en la que importe lo que quieres entrenar…', true); }
    const r = repaso ? await api('/api/review_next', {})
                     : await api('/api/new', {team:$('#team').value, rival:$('#rival').value, kind: k2, realistic: OPT.realistic});
    if (r.kind === 'preview') { startPreview(r); $('#newBtn').disabled = false; return; }
    startPosition(r);
  } catch(e){
    overlay(`<div class="ball"></div><b>${repaso ? 'Nada que repasar' : 'No se pudo generar'}</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ '+esc(e.message)); BUSY=false;
  }
  $('#newBtn').disabled = false;
}
function flagsHTML(o){
  const f = [];
  if (o.review) f.push('repaso'); if (o.realistic) f.push('realista'); if (o.endgame) f.push('final calculado');
  return f.length ? `<span class="flags">${f.map(x=>`<span>${x}</span>`).join('')}</span>` : '';
}
function reviewIntro(rv){
  if (!rv) return '';
  return `<p>🔁 <b>Repaso</b> de un error del ${esc(rv.fecha)}${rv.repasos ? ` (repasado ${rv.repasos} ${rv.repasos>1?'veces':'vez'})` : ''}${rv.adelantado ? '. Aún no tocaba: lo adelanto porque no tienes ninguno pendiente' : ''}. Juega como si fuera nuevo.</p>`;
}
function startPosition(r){
  $('#replayCard').style.display = 'none'; $('#controlsCard').style.display = ''; $('#fieldCard').style.display = '';
  TP = null; $('#tp').className = ''; $('#mons').style.display = '';
  POS = r; PICK=[null,null]; PEND=[null,null];
  drawField(); overlay(null); BUSY=false; drawControls();
  if (r.focus) { FOCUS = r.focus.cat; try { localStorage.setItem('vgclab.focus', FOCUS); } catch(e){} }
  $('#log').innerHTML = `<p class="turn">Turno ${POS.turn} · ${ES.kind[POS.kind]||POS.kind}</p>${flagsHTML(POS)}` + reviewIntro(POS.review) +
    (r.focus ? `<p>🎯 Entrenando: <b>${esc(r.focus.label)}</b>. En esta posición importa.</p>` : '') +
    (r.critical ? `<p>⚠ <b>Decisión crítica</b> · dificultad ${r.critical.difficulty}. Aquí una jugada razonable puede costar la partida.</p>` : '') +
    `<p class="dim">Pasa el ratón por encima de un Pokémon para ver su hoja: tus stats reales; del rival, sólo lo que enseña su hoja de equipo.</p>` + fakeOutNote();
  SHEETS = POS.sheets || null; drawSheet();
  setStatus('¿Qué harán tus Pokémon?');
}
function reviewHTML(rv){
  if (!rv) return '';
  if (rv.guardado) return '<div class="rv saved">📌 Guardado en <b>Repasar mis errores</b>: te lo volveré a plantear mañana.</div>';
  if (!rv.repaso) return '';
  const a = rv.antes || {};
  const antes = a.eleccion ? `La otra vez (${esc(a.fecha||'')}) elegiste «${esc(a.eleccion)}» y perdiste ${(+a.perdida).toFixed(2)}.` : '';
  if (rv.dominado) return `<div class="rv ok">🏆 <b>¡Dominado!</b> Lo has acertado en todos los repasos: ya no volverá a salir. ${antes}</div>`;
  if (rv.ok) return `<div class="rv ok">✓ <b>Repaso superado.</b> ${antes} Volverá dentro de ${rv.proximo} días para afianzarlo.</div>`;
  return `<div class="rv bad">✗ <b>Repaso fallado.</b> ${antes} Volverá mañana.</div>`;
}
async function evaluate(){
  if (BUSY) return; BUSY = true; drawControls();
  setStatus('Analizando la posición con el simulador (unos segundos)' +
            (POS.kind === 'final' ? ', y después el final hasta el último turno…' : '…'), true);
  const choice = PICK[0].choice + ', ' + PICK[1].choice;
  try {
    const r = await api('/api/evaluate', {id:POS.id, choice, label:jointLabel()});
    await playTurn(r.events, r.reply);
    showResult(r);
    setStatus(`Pulsa <b>${esc($('#newBtn').textContent)}</b> para seguir.`); loadHistory();
  } catch(e){ setStatus('⚠ '+esc(e.message)); BUSY=false; drawControls(); }
}
/* secciones plegables que recuerdan si las dejaste abiertas */
function sec(key, title, body, openDefault, note){
  return `<details class="sec" data-key="${key}" data-def="${openDefault?1:0}"><summary>${title}${note ? `<small>${note}</small>` : ''}</summary><div class="body">${body}</div></details>`;
}
function wireResult(box){
  for (const d of box.querySelectorAll('details[data-key]')) {
    let st = null; try { st = localStorage.getItem('vgclab.sec.' + d.dataset.key); } catch(e){}
    d.open = st === null ? d.dataset.def === '1' : st === '1';
    d.addEventListener('toggle', () => { try { localStorage.setItem('vgclab.sec.' + d.dataset.key, d.open ? '1' : '0'); } catch(e){} });
  }
  for (const b of box.querySelectorAll('.morebtn')) b.onclick = () => {
    const t = b.previousElementSibling; t.classList.toggle('all');
    b.textContent = t.classList.contains('all') ? 'Ver menos' : b.dataset.label;
  };
  for (const g of box.querySelectorAll('.tabs2')) {
    const panes = [...g.parentElement.querySelectorAll(':scope > .tabp')];
    g.querySelectorAll('button').forEach((b, i) => b.onclick = () => {
      g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      panes.forEach((p, k) => p.hidden = k !== i);
    });
  }
  const card = $('#resultCard');
  setTimeout(() => card.scrollIntoView({behavior: 'smooth', block: 'start'}), 50);
}
function listBody(items){ return `<ul>${items.map(l=>`<li>${md(l)}</li>`).join('')}</ul>`; }
function whyBody(lines){ return lines && lines.length ? `<div class="why">${listBody(lines)}</div>` : ''; }
/* resumen: las primeras razones a la vista y el resto con «Ver todas» */
function whyShort(lines, n = 3){
  if (!lines || !lines.length) return '';
  return `<div class="why"><ul>${lines.map((l, i) => `<li${i >= n ? ' class="more"' : ''}>${md(l)}</li>`).join('')}</ul>` +
    (lines.length > n ? `<button class="morebtn" data-label="Ver las ${lines.length} razones">Ver las ${lines.length} razones</button>` : '') + '</div>';
}
function valueBar(q, lo, hi){
  const pos = x => ((x-lo)/(hi-lo))*100, zero = pos(0), a = Math.min(zero, pos(q)), w = Math.abs(pos(q) - zero);
  return `<div class="vbar" style="--z:${zero}%"><i style="left:${a}%;width:${Math.max(1,w)}%;background:${q>=0?'var(--good)':'var(--bad)'}"></i></div><small class="muted">${q>=0?'+':''}${q.toFixed(2)}</small>`;
}
/* tabla con las primeras N filas (más la tuya) y un botón para ver el resto */
function topTable(head, rows, rowHTML, n){
  const keep = new Set(rows.slice(0, n)); rows.forEach(o => { if (o.mine) keep.add(o); });
  const extra = rows.length - keep.size;
  return `<table>${head}${rows.map((o, i) => rowHTML(o, i, keep.has(o) ? '' : 'more')).join('')}</table>` +
    (extra > 0 ? `<button class="morebtn" data-label="Ver las ${rows.length}">Ver las ${rows.length}</button>` : '');
}
const LEGEND_POS = `<details class="legend" data-key="legendPos" data-def="0"><summary>¿Qué significan los números?</summary>
<ul><li><b>Valor</b>: cómo te va con cada opción contra la estrategia del rival, de −1 a +1, tras simular el turno muchas veces. 0 = igualado; ±0,1 ventaja pequeña; ±0,3 clara; ±0,5 o más grande (≈ un KO de diferencia).</li>
<li><b>Equil.</b>: con qué frecuencia jugaría esa opción la estrategia óptima. Si hay varias con %, a veces conviene mezclar para no ser predecible.</li>
<li><b>Pérdida</b> = valor de la mejor − valor de la tuya. Menos de 0,03 (o una jugada que la estrategia óptima usa) → correcta; menos de 0,20 → aceptable; de 0,20 a 0,35 → error; más → error grave. <b>Puntos</b>: 100 hasta 0,05 de pérdida y bajan hasta 0 en 0,50. La escala está comprobada con 160 partidas de jugadores de 1500+: por debajo de 0,20 la posición no empeora después de forma apreciable (es un matiz dentro del margen del cálculo); a partir de 0,20 sí.</li>
<li><b>Lo que esperaba el rival</b>: con qué frecuencia jugaría cada respuesta su estrategia óptima.</li>
<li>Diferencias de 0,03–0,05 son ruido de la simulación: fíjate en las razones del «¿Por qué?».</li></ul></details>`;

function ratingHTML(rt){
  if (!rt) return '';
  const up = rt.delta >= 0;
  return `<div class="rate"><span>Dificultad <b>${rt.difficulty}</b></span><span>${rt.area === 'preview' ? 'Rating de team preview' : 'Rating táctico'} <b>${rt.rating}</b> <em class="${up ? 'up' : 'down'}">${up ? '+' : ''}${rt.delta.toFixed(0)}</em></span><span class="muted">esperado ${rt.expected} puntos</span></div>`;
}
function showResult(r){
  if (r.seconds !== undefined) sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display='block';
  const box = $('#result'); box.style.display='block';
  const qs = r.options.map(o=>o.q), lo=Math.min(...qs,-0.1), hi=Math.max(...qs,0.1);
  const best = r.options.find(o => o.best), mineO = r.options.find(o => o.mine);
  const mood = r.tone === 'good' ? 'good' : r.tone === 'ok' ? 'ok' : 'bad';
  const bestTxt = best ? `<b>${esc(best.label)}</b>` : '';
  const said = {
    good: best && !best.mine ? `${pickOf(['¡Bien visto!', '¡Eso es!', 'Buena lectura.'], POS.id)} También valía ${bestTxt}.` : `${pickOf(['¡Bien visto!', '¡Eso es!', 'Buena lectura.'], POS.id)} Es justo lo que haría yo.`,
    ok: r.prudente ? 'Discutible: tu jugada prepara el turno que viene y el cálculo de un turno la ve peor. Pregúntate si ese plan rinde de verdad.'
                   : `Casi. La mejor era ${bestTxt}, pero la diferencia es pequeña.`,
    bad: `${pickOf(['Uy, esta costaba.', 'Aquí se escapaba algo.', 'Ésta tenía trampa.'], POS.id)} La mejor era ${bestTxt}.`,
  }[mood];
  const play = lbl => esc(lbl || '').split(' | ').map(x => `<div>${x.replace(/^([^:]+):/, '<b>$1:</b>')}</div>`).join('');
  let h = rooHTML(said, mood, 60) +
    `<div class="vrow"><span class="vbadge ${r.tone}">${esc(r.tone === 'bad' ? r.verdict : r.verdict.split(':')[0])}</span>
      <span class="muted">${r.tone === 'good' ? '' : `pierdes <b>${r.loss.toFixed(2)}</b> frente a la mejor · `}<b>${r.points}</b> puntos${r.seconds !== undefined ? ` · pensaste ${r.seconds} s` : ''}${flagsHTML({realistic:r.realistic, endgame:r.endgame})}</span></div>`;
  if (best && !best.mine) h += `<div class="vplays"><div class="vp best"><span>Mejor jugada</span>${play(best.label)}</div><div class="vp"><span>Tu jugada</span>${play(mineO && mineO.label)}</div></div>`;
  const after = `${ratingHTML(r.rating)}${catsHTML(r.cats)}${reviewHTML(r.review)}`;
  h += `<h4 class="whyhead">Por qué</h4><div class="sumwhy">${whyShort(r.why)}</div>${after}
    <div class="row vnext"><button class="btn primary" data-next>${SESSION && SESSION.active ? 'Siguiente ▸' : 'Siguiente posición ▸'}</button><span class="muted">Intro = siguiente</span></div>
    <h4 class="dethead">Detalles</h4>`;
  h += sec('opts', 'Tus opciones', topTable(
    r.endgame ? '<tr><th>Opción</th><th style="width:100px">Valor 1 turno</th><th style="width:130px">Ganas (hasta el final)</th><th style="width:52px">Equil.</th></tr>'
           : '<tr><th>Opción</th><th style="width:110px">Valor</th><th style="width:52px">Equil.</th></tr>', r.options,
    (o, i, cls) => `<tr class="${cls} ${o.mine?'mine':''} ${o.best?'best':''}"><td>${o.best?'★ ':''}${esc(o.label)}${o.mine?' <b style="color:var(--gold)">(tú)</b>':''}</td>
      <td>${valueBar(o.q, lo, hi)}</td>${r.endgame ? `<td>${o.q2 === undefined ? '<small style="color:var(--muted)">—</small>' : `<div class="pbar"><div class="vbar"><i style="left:0;width:${Math.round((o.q2 + 1) * 50)}%;background:${o.q2 >= 0 ? 'var(--good)' : 'var(--bad)'}"></i></div><small>${Math.round((o.q2 + 1) * 50)} %</small></div>`}</td>` : ''}
      <td>${Math.round(((r.endgame && o.eq2 !== undefined) ? o.eq2 : o.eq)*100)}%</td></tr>`, 5), false, `${r.options.length} jugadas valoradas`).replace('data-key="opts"', 'data-key="opts2"');
  if (r.core) {
    const C = r.core, all = C.m.flat(), lo3 = Math.min(...all), hi3 = Math.max(...all);
    const cell = v => { const t = hi3 > lo3 ? (v - lo3) / (hi3 - lo3) : 0.5; const c = v >= 0 ? `rgba(63,208,127,${0.12 + 0.4 * Math.min(1, v / Math.max(0.01, hi3))})` : `rgba(242,95,92,${0.12 + 0.4 * Math.min(1, v / Math.min(-0.01, lo3))})`;
      return `<td class="cm" style="background:${c}">${v >= 0 ? '+' : ''}${v.toFixed(2)}</td>`; };
    h += sec('core', 'La matriz de la decisión', `<div class="mxwrap"><table class="coremx"><tr><th>Tu jugada · frecuencia óptima</th>${C.cols.map(c => `<th title="${esc(c.label)}">${esc(c.label)}<small>${Math.round(c.p * 100)} %</small></th>`).join('')}</tr>` +
      C.rows.map((rw, i) => `<tr class="${rw.mine ? 'mine' : ''}"><td>${rw.best ? '★ ' : ''}${esc(rw.label)}${rw.mine ? ' <b style="color:var(--gold)">(tú)</b>' : ''} <small class="muted">${Math.round(rw.p * 100)} %</small></td>${C.m[i].map(cell).join('')}</tr>`).join('') +
      `</table></div><p class="note">Filas: tus jugadas y con qué frecuencia las juega la estrategia óptima. Columnas: lo que puede hacer él (y cuánto lo juega la suya). Casillas: cómo te va (−1 a +1). Si ninguna fila es la mejor en todas las columnas, no hay jugada segura: hay que leerle o mezclar en esas proporciones.</p>`,
      false, `${C.rows.filter(x => x.p >= 0.15).length} jugadas en la mezcla`);
  }
  if ((r.experiencia || []).length) {
    const ex = r.experiencia;
    h += sec('exp', 'Lo que suelen jugar los jugadores fuertes aquí', `<table>${ex.map(e => `<tr><td>${esc(e.label)}</td><td style="width:120px"><div class="pbar"><div class="vbar"><i style="left:0;width:${e.p}%;background:var(--gold)"></i></div><small>${e.p}%</small></div></td></tr>`).join('')}</table>
      <p class="note">Aprendido de miles de decisiones de jugadores de 1500+. No es el cálculo: es la «experiencia». Cuando el cálculo ve una diferencia clara manda el cálculo; en jugadas casi iguales, o con beneficio a largo plazo (cambiar, proteger, preparar), pesa también esto.</p>`,
      false, `${ex[0].p} %: ${esc(ex[0].label)}`);
  }
  const top = r.expected[0];
  h += sec('expected', 'Lo que esperaba el rival', `<table>${r.expected.slice(0,5).map(e => `<tr><td>${esc(e.label)}</td><td style="width:120px"><div class="pbar"><div class="vbar"><i style="left:0;width:${Math.round(e.p*100)}%;background:var(--blue)"></i></div><small>${Math.round(e.p*100)}%</small></div></td></tr>`).join('')}</table>`,
    false, top ? `${Math.round(top.p*100)} %: ${esc(top.label)}` : '');
  h += LEGEND_POS;
  box.innerHTML = h;
  wireResult(box);
  const nx = box.querySelector('[data-next]'); if (nx) nx.onclick = () => $('#newBtn').click();
}
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function who(ident){ const mine = ident.startsWith('p1'); return (mine?'Tu ':'El rival ') + ident.split(': ').slice(1).join(': '); }
function pct(hp){ const m = /^(\d+)\/(\d+)/.exec(hp||''); return m ? Math.round(100*(+m[1])/(+m[2])) : (hp&&hp.startsWith('0')?0:null); }
function elFor(ident, cls){ const s = ident.startsWith('p1')?0:1, slot = ident[2]==='a'?0:1; return document.querySelector(`.${cls}[data-side="${s}"][data-slot="${slot}"]`); }
function replay(el, cls){ if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function floatText(mon, text, kind){
  if (!mon) return;
  const f = document.createElement('div'); f.className = `float ${kind}`; f.textContent = text;
  const me = mon.classList.contains('me');
  const left = parseFloat(getComputedStyle(mon).left), bottom = parseFloat(getComputedStyle(mon).bottom);
  f.style.left = left + 'px'; f.style.top = (381 - bottom - (me ? 150 : 100)) + 'px';
  $('#mons').appendChild(f); setTimeout(() => f.remove(), 1200);
}
async function playTurn(events, reply, header){
  if (PANE !== 'log' && window.innerWidth > 1180) showPane('log');
  const L = $('#log');
  const add = (html, c='') => { const p=document.createElement('p'); if(c) p.className=c; p.innerHTML=html; L.appendChild(p); L.scrollTop=L.scrollHeight; };
  const say = html => setStatus(html);
  add(header || 'Simulación del turno', 'turn');
  if (reply) add(`<span class="dim">El rival juega su respuesta más probable: ${esc(reply)}</span>`);
  for (const e of events) {
    const t = e[0];
    if (t==='turn' || t==='upkeep') continue;
    if (t==='move') {
      const txt = `<span class="big">${esc(who(e[1]))}</span> usa <b>${esc(e[2])}</b>!`;
      add(txt); say(txt);
      replay(elFor(e[1],'mon'), e[1].startsWith('p1') ? 'lunge-me' : 'lunge-foe'); await sleep(650);
    }
    else if (t==='-damage' || t==='-heal') {
      const p = pct(e[2]); const st = elFor(e[1],'stat'), mon = elFor(e[1],'mon');
      let prev = null;
      if (st && p!==null) { const i=st.querySelector('.bar>i'); prev = parseFloat(i.style.width); i.style.width=p+'%'; i.style.backgroundColor=hpColor(p); st.querySelector('.hpt').textContent = p+'%'; }
      if (t==='-damage') replay(mon, 'hit');
      if (prev !== null && p !== null && prev !== p) floatText(mon, `${p>prev?'+':'−'}${Math.abs(Math.round(p-prev))}%`, p>prev?'heal':'dmg');
      const from = e[3] && e[3].startsWith('[from]') ? ` <span class="dim">(${esc(e[3].slice(7))})</span>` : '';
      add(`${esc(who(e[1]))} ${t==='-damage'?'baja':'sube'} al <b>${p}%</b>${from}`, 'dim'); await sleep(600);
    }
    else if (t==='faint') { const mon=elFor(e[1],'mon'); if(mon) mon.classList.add('fainted'); const st=elFor(e[1],'stat'); if(st) st.style.opacity=.35;
      const txt=`¡${esc(who(e[1]))} se ha debilitado!`; add(`<b class="ko">${txt}</b>`); say(txt); await sleep(700); }
    else if (t==='-supereffective') { add('¡Es muy eficaz!','se'); say('¡Es muy eficaz!'); }
    else if (t==='-resisted') add('No es muy eficaz…','dim');
    else if (t==='-immune') add(`No afecta a ${esc(who(e[1]))}…`,'dim');
    else if (t==='-crit') { add('¡Un golpe crítico!','se'); say('¡Un golpe crítico!'); }
    else if (t==='-miss') add(`¡${esc(who(e[1]))} ha fallado!`,'dim');
    else if (t==='-fail') add('¡Pero ha fallado!','dim');
    else if (t==='-activate' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) add(`¡${esc(who(e[1]))} se protege!`,'dim');
    else if (t==='-activate' && /Psychic Terrain/.test(e[2]||'')) { const txt = `¡El Campo Psíquico protege a ${esc(who(e[1]).replace(/^Tu |^El rival /,''))}!`; add(`<b>${txt}</b>`); say(txt); }
    else if (t==='-singleturn' && /Protect|Detect|Spiky|King|Silk|Obstruct|Burning|Baneful/.test(e[2]||'')) add(`${esc(who(e[1]))} se prepara para protegerse.`,'dim');
    else if (t==='-mega') { const txt=`¡${esc(who(e[1]))} ha megaevolucionado!`; add(`<b style="color:#c79bff">${txt}</b>`); say(txt); await sleep(300); }
    else if (t==='detailschange') {
      const mon = elFor(e[1],'mon'), name = e[2].split(',')[0];
      if (mon) { mon.innerHTML=''; mon.appendChild(spriteImg(monFromName(name), e[1].startsWith('p1'))); replay(mon,'megaflash'); }
      const st = elFor(e[1],'stat'); if (st) st.querySelector('.name').textContent = name;
      await sleep(700);
    }
    else if (t==='switch' || t==='drag') {
      const name = e[2].split(',')[0], p = pct(e[3]);
      const mon = elFor(e[1],'mon'), st = elFor(e[1],'stat');
      if (mon) { mon.classList.remove('fainted'); mon.innerHTML=''; mon.appendChild(spriteImg(monFromName(name), e[1].startsWith('p1'))); replay(mon,'enter'); }
      if (st) { st.style.opacity=1; st.querySelector('.name').textContent=name; const i=st.querySelector('.bar>i'); i.style.width=(p??100)+'%'; i.style.backgroundColor=hpColor(p??100); st.querySelector('.hpt').textContent=(p??100)+'%'; }
      const txt = `${e[1].startsWith('p1')?'¡Adelante,':'El rival saca a'} <b>${esc(name)}</b>!`;
      add(txt); say(txt); await sleep(650);
    }
    else if (t==='cant' && (e[2]||'').startsWith('ability:') && (e[4]||'').startsWith('[of]')) {
      const txt = `¡${esc(who(e[1]))} bloquea el ${esc(e[3])} con ${esc(e[2].slice(9))}!`; add(`<b>${txt}</b>`); say(txt); }
    else if (t==='cant') add(`${esc(who(e[1]))} no puede moverse (${esc(e[2])}).`,'dim');
    else if (t==='-boost' || t==='-unboost') add(`${esc(who(e[1]))}: ${t==='-boost'?'+':'-'}${e[3]} ${ES.boost[e[2]]||e[2]}`,'dim');
    else if (t==='-status') add(`${esc(who(e[1]))} queda ${ES.status[e[2]]||e[2]}.`,'dim');
    else if (t==='-weather' && !(e[2]||'').includes('upkeep') && e[1]!=='none') add(`El clima cambia: ${esc(ES.weather[e[1]]||e[1])}`,'dim');
    else if (t==='-fieldstart') add(`${esc((e[1]||'').replace('move: ',''))} empieza.`,'dim');
    else if (t==='-sidestart') add(`${esc((e[2]||'').replace('move: ',''))} en el lado ${e[1].startsWith('p1')?'tuyo':'rival'}.`,'dim');
    else if (t==='-enditem') add(`${esc(who(e[1]))} usa/pierde ${esc(e[2])}.`,'dim');
  }
  BUSY = false;
}
/* ---------------- explicación ---------------- */
const md = t => esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
function whyHTML(lines, title){
  if (!lines || !lines.length) return '';
  return `<div class="why"><h4>${esc(title || '¿Por qué?')}</h4><ul>${lines.map(l=>`<li>${md(l)}</li>`).join('')}</ul></div>`;
}
function verdictHTML(r, extra){
  return `<div class="verdict ${r.tone}"><div class="ring" style="--p:${r.points}"><span>${r.points}</span></div>
    <div class="vt"><b>${esc(r.verdict)}</b><small>${extra}</small></div></div>`;
}

/* leyenda de los números del team preview */
const LEGEND_TP = `<details class="legend" id="legendTP"><summary>¿Qué significan los números?</summary>
<h5>Valor (+0,57, −0,21…)</h5>
<p>Cómo va el combate <b>tras el primer turno</b> con ese lead, de −1 a +1. La app monta la partida con tus leads y los 2 de atrás más lógicos contra cada lead probable del rival, simula el turno 1 (unas 6 jugadas tuyas contra 6 suyas, varias veces cada una por críticos, velocidad y fallos) y puntúa cómo queda: vida restante, debilitados, estados, cambios de características y Viento Afín, Espacio Raro o pantallas. Supone que los dos jugáis el turno de forma óptima, sin adivinar la jugada del otro, y hace la media según lo probable que es cada lead suyo.</p>
<ul><li><b>0</b>: igualado · <b>±0,1</b>: ventaja pequeña · <b>±0,3</b>: clara · <b>±0,5 o más</b>: grande</li>
<li>Referencia: <b>+0,55 ≈ ir un KO por delante</b> tras el turno 1.</li>
<li>No es una probabilidad de ganar. Solo ve el primer turno: un plan que rinde en el turno 3 cuenta solo en parte.</li></ul>
<h5>Columnas «Tú» y «Mejor»</h5>
<p>El mismo valor contra <b>un lead suyo concreto</b>, con tu pareja y con la mejor. Ahí ves contra qué lead del rival pierdes más.</p>
<h5>Golpes graves (1,6)</h5>
<p>Cuántas veces un Pokémon de su lead puede quitarle <b>la mitad de la vida o más</b> a uno de tus dos leads <b>con un solo ataque</b>. Por cada lead suyo hay 4 cruces posibles (sus 2 contra tus 2), así que va de 0 a 4, con la media según la probabilidad de cada lead suyo. <b>Cuanto más bajo, menos debilidades.</b></p>
<ul><li>Daño real del simulador: Megas evolucionadas, tirada media y precisión del ataque; sin críticos, clima, campos ni Intimidación.</li>
<li>Es orientativo y no decide el ranking: el mejor lead puede recibir más golpes graves si a cambio pega más fuerte o es más rápido; eso ya lo recoge el valor.</li></ul>
<h5>Probabilidad de sus leads (51 %, «lead 100 %»)</h5>
<p>Es una <b>estimación</b>, no datos de uso reales. Puntúa cada pareja del rival por lo bien que encaja contra tu equipo (cobertura, amenazas, velocidad) y por su sinergia: Fake Out, Viento Afín, clima con quien lo aprovecha, Espacio Raro, Indeedee… El porcentaje de cada carta es la suma de las parejas en las que aparece; «lead 100 %» es que sale en todos los leads probables.</p>
<h5>Pérdida, puntos y veredicto</h5>
<ul><li><b>Pérdida</b> = valor del mejor lead − valor del tuyo (p. ej. +0,57 − 0,47 = 0,10).</li>
<li><b>Puntos</b> = 100 × (1 − pérdida / 0,4): con 0,10 de pérdida, 75 puntos; con 0,4 o más, 0.</li>
<li><b>Veredicto</b>: menos de 0,03 → correcto (mínimo 90 puntos) · menos de 0,10 → aceptable · 0,10 o más → mejorable.</li></ul>
<p class="muted">Con diferencias de 0,02–0,03 los dos leads son prácticamente equivalentes (las simulaciones tienen algo de ruido). Fíjate más en el puesto del ranking y en el «¿Por qué?» que en la cifra exacta.</p>
</details>`;

/* ---------------- modo team preview ---------------- */
let TP = null, POLL = null;
async function newPreview(){
  BUSY = true; $('#newBtn').disabled = true; $('#resultCard').style.display='none';
  setStatus('Preparando el team preview…', true);
  overlay('<div class="ball spin"></div><b>Preparando el team preview…</b><p>Calculando qué leads suele sacar el rival.</p>');
  try {
    startPreview(await api('/api/preview_new', {team:$('#team').value, rival:$('#rival').value, realistic: OPT.realistic}));
  } catch(e){
    overlay(`<div class="ball"></div><b>No se pudo preparar</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ '+esc(e.message)); BUSY=false;
  }
  $('#newBtn').disabled = false;
}
function startPreview(r){
  TP = r;
  SHEETS = {ours: TP.ours, theirs: TP.theirs}; POS = null; drawSheet();
  Object.assign(TP, {sel:[], done:0, ready:false, result:null});
  $('#mons').innerHTML=''; $('#mons').style.display='none'; $('#fieldinfo').innerHTML='';
  $('#teambar').className=''; $('#kindbadge').textContent='';
  $('#resultCard').style.display='none';
  drawTP(); overlay(null); BUSY = false; drawTPControls();
  $('#log').innerHTML = `<p class="turn">Team preview · vs ${esc(TP.rival)}</p>${flagsHTML(TP)}` + reviewIntro(TP.review) +
    `<p class="dim">Pasa el ratón por encima de cada Pokémon para ver su hoja. Elige tus 4 en orden: los 2 primeros salen de lead.</p>`;
  setStatus('Elige tus 4: los 2 primeros salen de lead.');
  pollTP();
}
function pollTP(){
  clearTimeout(POLL);
  if (!TP || TP.ready) return;
  const id = TP.id;
  api('/api/preview_progress?id='+id).then(p => {
    if (!TP || TP.id !== id) return;
    TP.done = p.done; TP.ready = !!p.ready; updateProg();
    if (!TP.ready) POLL = setTimeout(pollTP, 1000);
  }).catch(() => { POLL = setTimeout(pollTP, 2000); });
}
function drawTP(){
  const tp = $('#tp'); tp.className = 'on'; tp.innerHTML = '';
  tp.insertAdjacentHTML('beforeend', `<span class="tplbl foe">Equipo rival · ${esc(TP.rival)}</span><span class="tplbl me">Tu equipo · ${TP.result?'resultado':'elige 4 (2 de lead)'}</span>`);
  for (const [key, list] of [['foe', TP.theirs], ['me', TP.ours]]) {
    const row = document.createElement('div'); row.className = 'tprow ' + key;
    list.forEach((m, i) => {
      const c = document.createElement('div'); c.className = 'tpc';
      const sp = document.createElement('div'); sp.className = 'sp'; sp.appendChild(spriteImg(m, false)); c.appendChild(sp);
      c.insertAdjacentHTML('beforeend', `<div class="n">${esc(m.name)}</div><div class="ty">${m.types.map(t=>`<img src="${SD}types/${t}.png" alt="${t}" onerror="this.replaceWith('${t} ')">`).join('')}</div><div class="it">${esc(m.item||'')}</div>`);
      if (key === 'me') {
        const k = TP.sel.indexOf(i);
        const bk = TP.result ? TP.result.best.indexOf(i) : -1;
        const role = n => n < 2 ? `Lead ${n + 1}` : 'Atrás';
        if (k >= 0) { c.classList.add('sel'); c.insertAdjacentHTML('beforeend', `<span class="badge n">${role(k)}${bk >= 0 ? ' ★' : ''}</span>`); }
        else if (bk >= 0) { c.classList.add('bestc'); c.insertAdjacentHTML('beforeend', `<span class="badge best">★ ${TP.result.full ? (bk < 2 ? 'Mejor lead' : 'Mejor atrás') : 'Mejor lead'}</span>`); }
        if (!TP.result) c.onclick = () => toggleTP(i);
      } else if (TP.result) {
        const p = TP.result.rivalLeads.reduce((a, r) => a + (r.pair.includes(i) ? r.p : 0), 0);
        if (p >= 0.05) c.insertAdjacentHTML('beforeend', `<span class="badge p">lead ${Math.round(p*100)} %</span>`);
      }
      c.onmousemove = e => showTip(e, m, key === 'me'); c.onmouseleave = hideTip;
      row.appendChild(c);
    });
    tp.appendChild(row);
  }
}
function toggleTP(i){
  if (TP.result || BUSY) return;
  const k = TP.sel.indexOf(i);
  if (k >= 0) TP.sel.splice(k, 1); else if (TP.sel.length < 4) TP.sel.push(i);
  drawTP(); drawTPControls();
}
function drawTPControls(){
  const c = $('#controls'); c.innerHTML = '';
  const box = document.createElement('div'); box.className = 'slot';
  box.innerHTML = `<div class="slot-h"><h3>Elige tus <em>4</em>: los 2 primeros salen de lead</h3></div>
    <details class="hint"><summary>💡 Pista</summary> Mira qué 4 suele traer y con qué lead abre (sinergias: Fake Out + Viento Afín, clima + quien lo aprovecha, Espacio Raro + lentos…). Busca los 4 que dejan menos amenazas suyas sin respuesta y, dentro de ellos, el lead que mejor juega el turno 1.</details>
    <p class="hint">Pulsa sobre tus Pokémon en el campo, en orden.</p>`;
  const chips = document.createElement('div'); chips.className = 'pickchips';
  for (let k = 0; k < 4; k++) {
    const i = TP.sel[k];
    if (i === undefined) { chips.insertAdjacentHTML('beforeend', `<span class="pickchip empty">${k < 2 ? 'Lead ' + (k + 1) : 'Atrás'}</span>`); continue; }
    const ch = document.createElement('span'); ch.className = 'pickchip'; ch.appendChild(iconImg(TP.ours[i])); ch.append(TP.ours[i].name); chips.appendChild(ch);
  }
  box.appendChild(chips);
  box.insertAdjacentHTML('beforeend', '<div class="prog"><i id="tpprog" style="width:0"></i></div><div class="muted" id="tpprogt" style="font-size:11.5px;margin-top:4px"></div>');
  c.appendChild(box);
  const sum = document.createElement('div'); sum.id = 'summary';
  const ready = TP.sel.length === 4;
  const nmz = a => a.map(i => TP.ours[i].name).join(' + ');
  sum.innerHTML = TP.sel.length ? `<span class="lab">Lead</span> <b>${esc(nmz(TP.sel.slice(0, 2)))}</b>${TP.sel.length > 2 ? ` · <span class="lab">Atrás</span> <b>${esc(nmz(TP.sel.slice(2)))}</b>` : ''}`
                                : '<span class="muted">Elige 4 Pokémon, en orden.</span>';
  const bar = document.createElement('div'); bar.className = 'row';
  const go = document.createElement('button'); go.className = 'btn primary'; go.textContent = 'Confirmar selección'; go.disabled = !ready || BUSY || !!TP.result; go.onclick = evaluateTP;
  const undo = document.createElement('button'); undo.className = 'btn'; undo.textContent = 'Deshacer'; undo.disabled = BUSY || !!TP.result; undo.onclick = () => { TP.sel = []; drawTP(); drawTPControls(); };
  bar.append(go, undo); sum.appendChild(bar); c.appendChild(sum);
  updateProg();
}
function updateProg(){
  const i = $('#tpprog'), t = $('#tpprogt'); if (!i || !TP) return;
  const f = TP.total ? TP.done / TP.total : 0;
  i.style.width = (TP.ready ? 100 : f * 100) + '%';
  t.textContent = TP.ready ? 'Simulaciones listas: al confirmar verás el resultado al momento.'
    : `Mientras piensas, simulo el turno 1 de cada lead tuyo y partidas enteras con cada selección de 4… ${Math.round(100 * f)} %`;
}
async function evaluateTP(){
  if (BUSY || !TP || TP.sel.length < 4) return;
  BUSY = true; drawTPControls();
  setStatus(TP.ready ? 'Analizando tu selección…' : 'Terminando las simulaciones (unos segundos)…', true);
  try {
    const r = await api('/api/preview_eval', {id: TP.id, pair: TP.sel});
    TP.result = r; TP.ready = true;
    drawTP(); showTPResult(r);
    const L = $('#log');
    L.insertAdjacentHTML('beforeend', `<p class="turn">Lo que suele traer el rival</p>` +
      r.rivalLeads.map(x => `<p><b>${esc(x.label)}</b> · ${Math.round(x.p*100)} %${x.back ? `<br><span class="dim">atrás: ${esc(x.back.map(i => TP.theirs[i].name).join(', '))}</span>` : ''}<br><span class="dim">${esc(x.tags.join(' · ') || 'sin sinergia especial')}</span></p>`).join('') +
      (r.full ? `<p class="turn">Mejor selección</p><p><b>${esc(r.bestLabel)}</b></p>`
              : `<p class="turn">Mejor lead</p><p><b>${esc(r.ranking.find(x=>x.best).label)}</b><br><span class="dim">Atrás: ${esc(r.bestBack.map(i=>TP.ours[i].name).join(' y '))}</span></p>`));
    L.scrollTop = L.scrollHeight;
    setStatus(`Pulsa <b>${esc($('#newBtn').textContent)}</b> para seguir.`); loadHistory();
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
  BUSY = false; drawTPControls();
}
const LEGEND_SEL = `<details class="legend" data-key="legendSel" data-def="0"><summary>¿Cómo se puntúa la selección?</summary>
<p>Cada una de tus 15 selecciones de 4 con cada lead posible (90 opciones) se puntúa con tres cosas, contra lo que suele traer el rival (sus leads probables con sus 2 de atrás):</p>
<ul><li><b>Turno 1</b> (40 %): el valor del lead tras simular el primer turno contra cada lead suyo, como en el modo de leads (−1 a +1).</li>
<li><b>Partidas</b> (40 %): partidas enteras simuladas con esos 4 (32 por selección), jugadas por el jugador heurístico en los dos bandos y con las mismas semillas para todas las selecciones. Cuenta el % de victorias y lo que queda en pie al final.</li>
<li><b>1 contra 1</b> (20 %): para cada Pokémon que suele traer, lo bien que le responde el mejor de tus 4 en la matriz.</li></ul>
<h5>Matriz «quién gana a quién»</h5>
<p>En cada casilla: <b>golpes que necesitas tú · golpes que necesita él</b> para el KO con el mejor ataque (daño medio, Megas evolucionadas, sin críticos ni clima). Si los dos necesitáis los mismos golpes, gana el más rápido. Verde: ganas; rojo: pierdes; gris: empate. Tus 4 van marcados y los que suele traer el rival llevan su %.</p>
<p>Es un cálculo 1 contra 1: no ve apoyo (Fake Out, redirección, Viento Afín), daño en área ni la Mega a mitad de partida. Por eso no decide solo: las partidas simuladas sí lo recogen.</p>
<h5>Veredicto</h5>
<ul><li><b>Pérdida</b> = total de la mejor − total de la tuya. Menos de 0,04 → correcta · menos de 0,10 → aceptable · más → mejorable. <b>Puntos</b> = 100 × (1 − pérdida / 0,4).</li></ul>
<p class="muted">Las partidas simuladas tienen ruido (unos ±0,05 en el total): dos selecciones a menos de esa distancia son prácticamente equivalentes. Fíjate en el ranking y en las debilidades sin cubrir.</p></details>`;
function matrixHTML(r){
  const M = r.matrix, mineS = new Set(TP.sel), bestS = new Set(r.best);
  const sym = v => v >= 1 ? 'w2' : v > 0 ? 'w1' : v === 0 ? 'eq' : v > -1 ? 'l1' : 'l2';
  let h = '<div class="mxwrap"><table class="mx"><tr><th></th>' + TP.theirs.map((m, j) =>
    `<th title="${esc(m.name)}"><div class="mxh">${esc(m.name)}</div><small>${M.presence[j] >= 0.05 ? Math.round(M.presence[j] * 100) + ' %' : '–'}</small></th>`).join('') + '</tr>';
  TP.ours.forEach((m, i) => {
    h += `<tr class="${mineS.has(i) ? 'msel' : ''}"><td class="mxn">${bestS.has(i) ? '★ ' : ''}${esc(m.name)}</td>`;
    M.d[i].forEach((c, j) => {
      const mv = M.moves && M.moves[i] ? M.moves[i][j] : '', tmv = M.tmoves && M.tmoves[i] ? M.tmoves[i][j] : '';
      const tip = `${m.name} contra ${TP.theirs[j].name}: tú ${c.hu < 99 ? `necesitas ${c.hu} golpe${c.hu > 1 ? 's' : ''} (${Math.round(c.off * 100)} % por golpe${mv ? ' con ' + mv : ''})` : 'no le haces casi nada'}; él ${c.ht < 99 ? `necesita ${c.ht} (${Math.round(c.thr * 100)} %${tmv ? ' con ' + tmv : ''})` : 'no te hace casi nada'}. ${c.spd > 0 ? 'Eres más rápido.' : c.spd < 0 ? 'Él es más rápido.' : 'Misma velocidad.'}`;
      h += `<td class="mxc ${sym(c.v)} ${M.presence[j] >= 0.2 ? '' : 'rare'}" title="${esc(tip)}">${c.hu < 99 ? c.hu : '–'}·${c.ht < 99 ? c.ht : '–'}</td>`;
    });
    h += '</tr>';
  });
  return h + '</table></div><p class="note">Casillas: golpes que necesitas · golpes que necesita él. Filas resaltadas: tus 4. ★: la mejor selección. Pasa el ratón por una casilla para el detalle.</p>';
}
function showTPResultFull(r){
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  const qs = r.ranking.map(o => o.q), lo = Math.min(...qs, -0.1), hi = Math.max(...qs, 0.1);
  let h = verdictHTML(r, `Pérdida frente a la mejor: ${r.loss.toFixed(2)} · pensaste ${r.seconds}s · turno 1 ${r.mine.lead >= 0 ? '+' : ''}${r.mine.lead.toFixed(2)} · ganas el ${Math.round(r.mine.win * 100)} % de las partidas simuladas${flagsHTML({realistic: r.realistic})}`);
  h += ratingHTML(r.rating) + reviewHTML(r.review);
  h += sec('whySel', '¿Por qué?', `<div class="tabs2"><button class="on">Tu selección</button><button>El lead</button></div>` +
    `<div class="tabp">${whyBody(r.why)}</div><div class="tabp" hidden>${whyBody(r.whyLead)}</div>`, true);
  h += sec('mx', 'Quién gana a quién (1 contra 1)', matrixHTML(r), true,
    r.weak.mine.length ? `${r.weak.mine.length} amenaza${r.weak.mine.length > 1 ? 's' : ''} sin respuesta en tus 4` : 'todas cubiertas');
  h += sec('rankSel', 'Ranking de selecciones', topTable(
    '<tr><th>Selección (lead · atrás)</th><th style="width:62px">Turno 1</th><th style="width:62px">Partidas</th><th style="width:52px">1 vs 1</th><th style="width:110px">Total</th></tr>', r.ranking,
    (o, i, cls) => `<tr class="${cls} ${o.mine ? 'mine' : ''} ${o.best ? 'best' : ''}"><td>${o.rank}. ${o.best ? '★ ' : ''}${esc(o.label)}${o.mine ? ' <b style="color:var(--gold)">(tú)</b>' : ''}</td>
      <td>${o.lead >= 0 ? '+' : ''}${o.lead.toFixed(2)}</td><td>${Math.round(o.win * 100)} %</td><td>${o.cover >= 0 ? '+' : ''}${o.cover.toFixed(2)}</td><td>${valueBar(o.q, lo, hi)}</td></tr>`, 6),
    true, `tu selección: puesto ${r.ranking.find(o => o.mine).rank} de 90`);
  h += sec('rivalSel', 'Contra lo que suele traer', '<table><tr><th>Su lead (y atrás)</th><th>Prob.</th><th>Turno 1 tú / mejor</th><th>Victorias tú / mejor</th></tr>' +
    r.rivalLeads.map(x => `<tr><td>${esc(x.label)}<div class="tags2">${x.back.map(i => `<span>${esc(TP.theirs[i].name)}</span>`).join('')}</div></td><td>${Math.round(x.p * 100)} %</td>
      <td><b style="color:${x.mine >= 0 ? 'var(--good)' : 'var(--bad)'}">${x.mine >= 0 ? '+' : ''}${x.mine.toFixed(2)}</b> / ${x.best >= 0 ? '+' : ''}${x.best.toFixed(2)}</td>
      <td><b>${Math.round(x.winMine * 100)} %</b> / ${Math.round(x.winBest * 100)} %</td></tr>`).join('') + '</table>', false,
    r.rivalLeads[0] ? `más probable: ${esc(r.rivalLeads[0].label)}` : '');
  h += LEGEND_SEL;
  box.innerHTML = h;
  wireResult(box);
}
function showTPResult(r){
  if (r.full) return showTPResultFull(r);
  sessionRecord({points: r.points, tone: r.tone});
  $('#resultCard').style.display = 'block';
  const box = $('#result'); box.style.display = 'block';
  const qs = r.ranking.map(o=>o.q), lo = Math.min(...qs, -0.1), hi = Math.max(...qs, 0.1);
  let h = verdictHTML(r, `Pérdida frente al mejor: ${r.loss.toFixed(2)} · pensaste ${r.seconds}s · valor medio de tu lead ${r.value>=0?'+':''}${r.value.toFixed(2)}${flagsHTML({realistic:r.realistic})}`);
  h += reviewHTML(r.review);
  // las dos explicaciones, en pestañas (empieza por la del mejor lead)
  const same = r.ranking.find(x => x.mine && x.best);
  const tabs = same ? [['Por qué es el mejor', r.whyBest], ['Detalles de tu lead', r.why]]
                    : [[`Por qué ${r.bestLabel} es mejor`, r.whyBest], ['Qué falla en tu lead', r.why]];
  h += sec('whyTP', '¿Por qué?', `<div class="tabs2">${tabs.map((t, i) => `<button class="${i ? '' : 'on'}">${esc(t[0])}</button>`).join('')}</div>` +
    tabs.map((t, i) => `<div class="tabp"${i ? ' hidden' : ''}>${whyBody(t[1])}</div>`).join(''), true);
  h += sec('rank', 'Ranking de leads', topTable(
    '<tr><th>Lead</th><th style="width:110px">Valor</th><th style="width:60px" title="Golpes de ≥50 % que reciben de sus leads probables">Golpes graves</th></tr>', r.ranking,
    (o, i, cls) => `<tr class="${cls} ${o.mine?'mine':''} ${o.best?'best':''}"><td>${i+1}. ${o.best?'★ ':''}${esc(o.label)}${o.mine?' <b style="color:var(--gold)">(tú)</b>':''}</td><td>${valueBar(o.q, lo, hi)}</td><td>${o.severe}</td></tr>`, 5),
    true, `tu lead: puesto ${r.ranking.findIndex(o => o.mine) + 1} de ${r.ranking.length}`);
  h += sec('rivalLeads', 'Contra sus leads probables', '<table><tr><th>Su lead</th><th>Prob.</th><th>Tú</th><th>Mejor</th></tr>' +
    r.rivalLeads.map(x => `<tr><td>${esc(x.label)}<div class="tags2">${x.tags.slice(0,2).map(t=>`<span>${esc(t)}</span>`).join('')}</div></td><td>${Math.round(x.p*100)} %</td>
      <td style="color:${x.mine>=0?'var(--good)':'var(--bad)'}">${x.mine>=0?'+':''}${x.mine.toFixed(2)}</td><td>${x.best>=0?'+':''}${x.best.toFixed(2)}</td></tr>`).join('') + '</table>',
    true, r.rivalLeads[0] ? `más probable: ${esc(r.rivalLeads[0].label)}` : '');
  h += LEGEND_TP.replace('id="legendTP"', 'data-key="legendTP" data-def="0"');
  box.innerHTML = h;
  wireResult(box);
}

/* ---------------- team sheet lateral ---------------- */
let SHEETS = null, SHEET_TAB = 0;
try { SHEET_TAB = +localStorage.getItem('vgclab.sheetTab') || 0; } catch(e){}
function natTxt(c){
  const S = {atk:'Atq', def:'Def', spa:'AtE', spd:'DfE', spe:'Vel'};
  if (!c.nature) return '';
  return ` · <b>${esc(c.nature)}</b>` + (c.natureUp ? ` <em><span class="u">+${S[c.natureUp]}</span> <span class="d">−${S[c.natureDown]}</span></em>` : ' <em>(neutra)</em>');
}
function sheetState(c, side){
  if (!POS) return null;
  const v = POS.view.sides[side].pokemon;
  const m = v.find(x => toID(x.baseSpecies) === toID(c.baseSpecies));
  if (!m) return (side === 1 && POS.hiddenBench) ? null : {cls:'out', txt: side === 0 ? 'no traído' : 'no traído'};
  if (m.fainted) return {cls:'fnt', txt:'debilitado'};
  if (m.active) return {cls:'act', txt:'en campo'};
  return {cls:'bench', txt:'atrás'};
}
function drawSheet(){
  $('#tabMine').classList.toggle('on', PANE === 'sheet' && SHEET_TAB === 0); $('#tabFoe').classList.toggle('on', PANE === 'sheet' && SHEET_TAB === 1);
  const box = $('#sheet');
  if (!SHEETS) { box.innerHTML = '<div class="empty">Aquí verás la hoja de tu equipo (objetos, habilidades, naturalezas y movimientos) y la del rival.</div>'; return; }
  const list = SHEET_TAB === 0 ? SHEETS.ours : SHEETS.theirs;
  box.innerHTML = '';
  if (SHEET_TAB === 1) box.insertAdjacentHTML('beforeend', '<p class="muted" style="font-size:11px;margin:0 0 6px">Hoja abierta del rival, como en un torneo: objetos, habilidades, movimientos y naturaleza (Stat Alignment); sus SP no se ven.</p>');
  for (const c of list) {
    const st = sheetState(c, SHEET_TAB);
    const d = document.createElement('div'); d.className = 'sh-m' + (st && st.cls === 'out' ? ' dim' : '');
    const h = document.createElement('div'); h.className = 'sh-h';
    h.appendChild(iconImg(c));
    h.insertAdjacentHTML('beforeend', `<div><b>${esc(c.name)}</b><small>@ ${esc(c.item || 'sin objeto')}</small></div>` +
      (st ? `<span class="sh-b ${st.cls}">${st.txt}</span>` : ''));
    d.appendChild(h);
    d.insertAdjacentHTML('beforeend', `<div class="sh-l">${esc(c.ability)}${natTxt(c)}${c.mega ? ` · <span title="${esc(c.mega.ability)}">Mega: ${esc(c.mega.name)}</span>` : ''}</div>`);
    d.insertAdjacentHTML('beforeend', '<div class="sh-mv">' + c.moves.map(m =>
      `<span style="background:${TYPE_COLORS[m.type]||'#ccc'}" title="${esc(m.type)} · ${esc(ES.cat[m.category]||m.category)}${m.basePower?' · '+m.basePower:''}${m.priority?' · prio '+(m.priority>0?'+':'')+m.priority:''}&#10;${esc(m.desc||'')}">${esc(m.name)}</span>`).join('') + '</div>');
    d.onmousemove = e => showTip(e, c, SHEET_TAB === 0); d.onmouseleave = hideTip;
    box.appendChild(d);
  }
}
function fakeOutNote(){
  const out = [];
  for (const [s, who] of [[0,'Tu'],[1,'Su']]) for (const m of POS.view.sides[s].pokemon) {
    if (!m.active) continue;
    const fo = (m.moves||[]).find(x => FIRST_TURN_MOVES.includes(x.id));
    if (!fo) continue;
    if (!m.firstTurn) { out.push(`<p class="dim">${who} ${esc(m.name)} lleva más de un turno en el campo: ${esc(fo.name)} fallaría.</p>`); continue; }
    // ¿a quién puede tocar? (Campo Psíquico, Armor Tail... protegen al otro bando)
    const targets = POS.view.sides[1-s].pokemon.filter(x => x.active);
    const safe = targets.filter(x => x.psyProtected || x.prioShield);
    if (safe.length && safe.length >= targets.length)
      out.push(`<p>🛡 ${who} <b>${esc(m.name)}</b> acaba de entrar, pero su ${esc(fo.name)} <b>no funciona</b>: ${safe.map(x=>esc(x.name)).join(' y ')} ${safe.length>1?'están protegidos':'está protegido'} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else if (safe.length)
      out.push(`<p>⚡ ${who} <b>${esc(m.name)}</b> acaba de entrar: ${esc(fo.name)} funciona, pero no contra ${esc(safe[0].name)} (${esc(safe[0].psyProtected ? 'Campo Psíquico' : safe[0].prioShield)}).</p>`);
    else
      out.push(`<p>⚡ ${who} <b>${esc(m.name)}</b> acaba de entrar: <b>${esc(fo.name)} funciona</b> este turno.</p>`);
  }
  return out.join('');
}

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

/* ---------------- análisis de partidas reales ---------------- */
let RP = null, RPPOLL = null;
function showReplayMode(on){
  $('#replayCard').style.display = on ? 'block' : 'none';
  if (on) {
    $('#quizCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
    $('#fieldCard').style.display = RP && RP.sel !== undefined ? '' : 'none';
    $('#tp').className = ''; $('#mons').style.display = '';
  } else { $('#controlsCard').style.display = ''; $('#fieldCard').style.display = ''; }
}
function enterReplay(){
  clearTimeout(RPPOLL);  $('.rp-in').style.display = ''; $('#rpTitle').textContent = 'Analizar una partida tuya';
  showQuizMode(false); showReplayMode(true);
  if (!RP) $('#resultCard').style.display = 'none';
  setStatus('Pega una repetición y pulsa «Analizar partida».');
}
async function startReplay(){
  const src = $('#rpSrc').value.trim();
  if (!src) { setStatus('⚠ Pega primero el enlace o el log de la repetición.'); return; }
  $('#rpGo').disabled = true; $('#resultCard').style.display = 'none'; $('#fieldCard').style.display = 'none';
  $('#rpReport').innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Leyendo la repetición…</div>';
  try {
    RP = await api('/api/replay/start', {source: src, team: $('#team').value, side: $('#rpSide').value});
    RP.prog = {turns: [], done: 0, total: RP.total};
    if (RP.sheets) { SHEETS = RP.sheets; POS = null; drawSheet(); }
    drawReplay(); pollReplay();
    setStatus('Analizando cada turno en segundo plano: puedes abrir los que ya estén listos.');
  } catch(e){ $('#rpReport').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
  $('#rpGo').disabled = false;
}
function pollReplay(){
  clearTimeout(RPPOLL);
  if (!RP) return;
  const id = RP.id;
  api('/api/replay/progress?id=' + id).then(p => {
    if (!RP || RP.id !== id) return;
    RP.prog = p; drawReplay();
    if (!p.ready) RPPOLL = setTimeout(pollReplay, 1500);
    else { setStatus(`Análisis terminado: precisión ${p.summary.precision ?? '–'}. Pulsa un turno para verlo.`); loadHistory(); }
  }).catch(() => { RPPOLL = setTimeout(pollReplay, 2500); });
}
function drawReplay(){
  const p = RP.prog || {}, s = p.summary || {};
  const res = RP.won === true ? '🏆 Victoria' : RP.won === false ? 'Derrota' : 'Sin resultado';
  let h = `<div class="rp-head">${s.precision !== undefined ? `<div class="ring" style="--p:${s.precision};--c:${s.precision >= 85 ? 'var(--good)' : s.precision >= 65 ? 'var(--ok)' : 'var(--bad)'}"><span>${Math.round(s.precision)}</span></div>` : '<div class="ring" style="--p:0"><span>…</span></div>'}
    <div class="vt"><b>${esc(RP.ourName)} vs ${esc(RP.oppName)}</b><br><small class="muted">${res} · ${RP.total} turnos · precisión media${RP.usedOurFile ? '' : ' · tu equipo según la hoja de la repetición (SP estimados)'}${RP.openSheets ? '' : ' · sin hoja abierta del rival: sets estimados con lo que se vio'}</small></div>
    <div class="counts">${s.turnos !== undefined ? `<span>✓ ${s.buenas} buenas</span><span style="border-color:var(--ok)">?! ${s.imprecisiones} imprecisiones</span><span style="border-color:var(--bad)">✗ ${s.errores} errores</span>` : ''}</div></div>`;
  if (!p.ready) h += `<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div><div class="muted" style="font-size:11.5px;margin-top:4px">Analizando turno ${Math.min((p.done || 0) + 1, RP.total)} de ${RP.total}…</div>`;
  if (s.peor) h += `<div class="rv bad">El turno que más te costó: <b>turno ${s.peor.turn}</b> (pérdida ${s.peor.loss.toFixed(2)}). Jugaste «${esc(s.peor.mine)}»; lo mejor era «${esc(s.peor.best)}».</div>`;
  if (p.ready && s.guardados) h += `<div class="rv saved">📌 ${s.guardados} error${s.guardados > 1 ? 'es' : ''} guardado${s.guardados > 1 ? 's' : ''} en «Repasar mis errores».</div>`;
  h += '<div class="rp-turns">';
  RP.turns.forEach((t, i) => {
    const a = (p.turns || [])[i];
    const ic = !a ? '<span class="spin" style="display:inline-block;width:10px;height:10px"></span>' : a.skipped ? '·' : a.tone === 'good' ? '✓' : a.tone === 'ok' ? '?!' : '✗';
    const cls = !a ? '' : a.skipped ? 'skip' : a.tone;
    const label = a && !a.skipped ? a.mine : (a && a.skipped ? (t.label || '') : (t.label || t.reason || ''));
    const title = a && a.skipped ? a.reason : (a && a.partial ? 'Evaluado en parte: ' + t.reason : '');
    h += `<button class="rp-t ${cls} ${RP.sel === i ? 'sel' : ''}" data-i="${i}" title="${esc(title)}"><span>T${t.turn}</span><span class="ic">${ic}</span><span class="pts">${a && !a.skipped ? a.points : ''}</span>
      <span class="lb">${esc(label)}${a && a.partial ? ' <span class="muted">(parcial)</span>' : ''}${a && a.skipped ? ` <span class="muted">— ${esc(a.reason)}</span>` : ''}</span><span class="loss">${a && !a.skipped ? '−' + a.loss.toFixed(2) : ''}</span></button>`;
  });
  h += '</div>';
  $('#rpReport').innerHTML = h;
  for (const b of document.querySelectorAll('.rp-t')) {
    const i = +b.dataset.i, a = (p.turns || [])[i];
    if (a && !a.skipped) b.onclick = () => openReplayTurn(i);
  }
}
async function openReplayTurn(i){
  RP.sel = i; drawReplay();
  setStatus('<span class="spin"></span>Cargando el turno…', true);
  try {
    const t = await api('/api/replay/turn', {id: RP.id, idx: i});
    POS = Object.assign({}, t, {review: null}); TP = null;
    $('#fieldCard').style.display = '';
    overlay(null);
    drawField();
    SHEETS = t.sheets; drawSheet();
    $('#log').innerHTML = `<p class="turn">Partida · turno ${t.turn}</p><p>Jugaste: <b>${esc(t.mine)}</b></p>` + fakeOutNote();
    showResult(Object.assign({}, t, {seconds: undefined}));
    $('#result').insertAdjacentHTML('afterbegin', `<div class="row" style="margin:0 0 10px"><button class="btn" id="rpPractice">🎯 Practicar este turno</button><span class="muted" style="font-size:12px">La posición al empezar el turno ${t.turn}, como ejercicio (modo realista).</span></div>`);
    $('#rpPractice').onclick = async () => {
      try { const r = await api('/api/replay/practice', {id: RP.id, idx: i}); showReplayMode(false); $('#kind').value = 'medio'; markNav('medio'); startPosition(r); }
      catch(e){ setStatus('⚠ ' + esc(e.message)); }
    };
    setStatus(`Turno ${t.turn}: la posición al empezar el turno y el análisis de lo que jugaste.`);
  } catch(e){ setStatus('⚠ ' + esc(e.message)); }
}

/* ---------------- revisar a la app: tú juzgas sus desacuerdos con jugadores fuertes ---------------- */
async function nextRevision(){
  if (BUSY) return;
  BUSY = true; $('#newBtn').disabled = true;  $('#resultCard').style.display = 'none'; $('#controlsCard').style.display = 'none';
  setStatus('Reconstruyendo la posición del desacuerdo y analizándola…', true);
  overlay('<div class="ball spin"></div><b>Buscando un desacuerdo…</b><p>Una jugada de un jugador de 1500+ que la app marca como error.</p>');
  try {
    const r = await api('/api/revision/next', {});
    POS = Object.assign({}, r, {review: null}); TP = null;
    $('#fieldCard').style.display = '';
    overlay(null);
    drawField();
    SHEETS = r.sheets; drawSheet();
    const v = r.rev;
    $('#log').innerHTML = `<p class="turn">Revisión · turno ${v.turn}</p><p><b>${esc(v.player || '')}</b> (${v.rating || '?'}) jugó: <b>${esc(v.jugador)}</b></p>` + fakeOutNote();
    showResult(Object.assign({}, r, {seconds: undefined}));
    const cats = (v.cats || []).map(c => esc(c.label)).join(' · ');
    $('#result').insertAdjacentHTML('afterbegin', `<div class="rv" style="margin:0 0 12px">
      <p style="margin:0 0 6px"><b>¿Quién tiene razón?</b> <span class="muted" style="font-size:12px">· quedan ${v.pending} · <a href="${esc(v.url)}" target="_blank" rel="noopener">ver la repetición</a> (turno ${v.turn})${cats ? ' · ' + cats : ''}</span></p>
      <p style="margin:0 0 8px;font-size:13px">El jugador (${v.rating || '?'}) jugó <b>${esc(v.jugador)}</b>. La app prefiere <b>${esc(v.app)}</b> (pérdida ${(+v.loss).toFixed(2)}).</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn" data-v="jugador">👤 El jugador</button><button class="btn" data-v="app">🤖 La app</button>
        <button class="btn" data-v="ambas">🤝 Las dos valen</button><button class="btn" data-v="nose">❔ No lo sé</button></div>
      <textarea id="revNote" rows="2" placeholder="Opcional: por qué (p. ej. «la app no ve que el Intimidate cambia el cálculo»)" style="width:100%;margin-top:8px"></textarea></div>`);
    for (const b of document.querySelectorAll('#result [data-v]')) b.onclick = async () => {
      try {
        const a = await api('/api/revision/answer', {id: v.id, veredicto: b.dataset.v, nota: $('#revNote').value});
        const st = a.stats || {};
        setStatus(st.app_ok != null ? `Guardado. De los ${st.counts.jugador + st.counts.app + st.counts.ambas} desacuerdos que has juzgado, la app tenía razón en el ${st.app_ok} %.` : 'Guardado.');
        BUSY = false; nextRevision();
      } catch(e){ setStatus('⚠ ' + esc(e.message)); }
    };
    setStatus('Mira la posición, el análisis de la app y decide quién tiene razón.');
  } catch(e){
    overlay(`<div class="ball"></div><b>Nada que revisar</b><p>${esc(e.message)}</p>`);
    setStatus('⚠ ' + esc(e.message));
  }
  BUSY = false; $('#newBtn').disabled = false;
}

/* ---------------- sesión guiada ---------------- */
let SESSION = null;
const SESS_PLAN = [['repaso', 4], ['mixto', 6], ['preview', 1], ['quiz', 5]];      // unos 15 minutos
const SESS_NAMES = {repaso: 'Tus errores pendientes', mixto: 'Posiciones críticas', critica: 'Posiciones críticas', preview: 'Team preview completo', quiz: 'Velocidades y daños'};
function showSessionCard(on){
  $('#sessCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard', '#planCard', '#progCard']) $(id).style.display = 'none';
}
async function enterSession(){
  clearTimeout(RPPOLL);
  let h = {};
  try { h = await api('/api/history'); } catch(e){}
  startSession(h);
}
function startSession(h){
  const pend = ((h || {}).repaso || {}).pendientes || 0;
  const blocks = SESS_PLAN.map(([kind, n]) => ({kind, n: kind === 'repaso' ? Math.min(n, pend) : n, done: 0, pts: [], ok: 0}))
    .filter(b => b.n > 0);
  SESSION = {active: true, len: 'diaria', blocks, i: 0, t0: Date.now(), awaiting: false, ratingStart: (h.rating || {}), errors: 0};
  showSessionCard(false);
  sessionNext();
}
function sessionBlock(){ return SESSION && SESSION.blocks[SESSION.i]; }
function drawSessBar(){
  const bar = $('#sessbar');
  if (!SESSION || !SESSION.active) { bar.className = ''; bar.innerHTML = ''; return; }
  const total = SESSION.blocks.reduce((a, b) => a + b.n, 0), done = SESSION.blocks.reduce((a, b) => a + b.done, 0);
  const b = sessionBlock(), mins = Math.floor((Date.now() - SESSION.t0) / 60000);
  bar.className = 'on';
  bar.innerHTML = `<b>Sesión de hoy</b><span>Bloque ${SESSION.i + 1} de ${SESSION.blocks.length}: ${esc(SESS_NAMES[b.kind])} · ${b.done}/${b.n}</span>
    <div class="sprog"><i style="width:${Math.round(100 * done / total)}%"></i></div><span class="muted">${done}/${total} · ${mins} min</span>
    <button class="btn" id="sessStop">Terminar</button>`;
  $('#sessStop').onclick = () => sessionEnd(true);
}
function sessionNext(){
  if (!SESSION || !SESSION.active) return;
  while (SESSION.i < SESSION.blocks.length && SESSION.blocks[SESSION.i].done >= SESSION.blocks[SESSION.i].n) SESSION.i++;
  if (SESSION.i >= SESSION.blocks.length) return sessionEnd(false);
  const b = sessionBlock();
  SESSION.awaiting = true;
  drawSessBar();
  if (b.kind === 'quiz') { QKIND = 'mix'; }
  $('#kind').value = b.kind;
  newExercise();
  $('#newBtn').textContent = 'Siguiente ▸';
}
function sessionRecord(res){
  if (!SESSION || !SESSION.active || !SESSION.awaiting) return;
  SESSION.awaiting = false;
  const b = sessionBlock(); if (!b) return;
  b.done++;
  if (res.points !== undefined) { b.pts.push(res.points); if (res.tone && res.tone !== 'good') SESSION.errors++; }
  if (res.correct !== undefined) { b.ok += res.correct ? 1 : 0; if (!res.correct) SESSION.errors++; }
  drawSessBar();
  $('#newBtn').textContent = (b.done >= b.n && SESSION.i === SESSION.blocks.length - 1) ? 'Ver el informe ▸' : 'Siguiente ▸';
}
async function sessionEnd(early){
  if (!SESSION) return;
  SESSION.active = false; SESSION.awaiting = false;
  drawSessBar();  let h = {};
  try { h = await api('/api/history'); } catch(e){}
  const r0 = SESSION.ratingStart || {}, r1 = h.rating || {};
  const dr = a => (r0[a] && r1[a]) ? r1[a].r - r0[a].r : 0;
  const mins = Math.round((Date.now() - SESSION.t0) / 60000);
  const rows = SESSION.blocks.filter(b => b.done).map(b => {
    const score = b.kind === 'quiz' ? `${Math.round(100 * b.ok / b.done)} % de acierto` : `${Math.round(b.pts.reduce((a, c) => a + c, 0) / b.pts.length)} puntos de media`;
    return {kind: b.kind, n: b.done, score};
  });
  const sign = x => x > 0 ? `<em class="up">+${x}</em>` : x < 0 ? `<em class="down">${x}</em>` : '=';
  const html = `<div class="pchart"><h4>${early ? 'Sesión terminada antes de tiempo' : '¡Sesión completada!'} · ${mins} min</h4>
    <table class="ptab"><tr><th>Bloque</th><th>Hechos</th><th>Resultado</th></tr>${rows.map(r => `<tr><td>${esc(SESS_NAMES[r.kind])}</td><td>${r.n}</td><td><b>${esc(r.score)}</b></td></tr>`).join('')}</table>
    <p style="margin:10px 0 0">Rating táctico ${r1.tactico ? r1.tactico.r : '–'} (${sign(dr('tactico'))}) · Team preview ${r1.preview ? r1.preview.r : '–'} (${sign(dr('preview'))}) · ${SESSION.errors} fallo${SESSION.errors === 1 ? '' : 's'}${SESSION.errors ? ', guardados para repasar' : ''}.</p></div>`;
  SESSION.report = rows.length ? html : '';
  if (rows.length && !early && !SESSION.errors) confetti();
  try { await api('/api/session/save', {minutes: mins, len: SESSION.len, early, blocks: rows, errors: SESSION.errors, dTactico: dr('tactico'), dPreview: dr('preview')}); } catch(e){}
  showHome();
  loadHistory();
}

/* ---------------- mi progreso ---------------- */
function showProgress(on){
  $('#progCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard', '#planCard']) $(id).style.display = 'none';
  else { $('#fieldCard').style.display = ''; $('#controlsCard').style.display = ''; }
}
async function enterProgress(){
  clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false);
  showProgress(true);
  setStatus('Tu progreso.');
  try {
    const [P, w] = await Promise.all([api('/api/progress'), api('/api/weak').catch(() => null)]);
    drawProgress(P);
    if (w) { $('#prog').insertAdjacentHTML('afterbegin', `<div class="pchart weakbox"><h4>Tu punto débil</h4>${weakHTML(w)}</div>`); wireWeak($('#prog')); }
    for (const b of document.querySelectorAll('#prog [data-go]')) b.onclick = () => goNav(b.dataset.go);
  }
  catch(e){ $('#prog').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
}
const fmtD = s => { const d = new Date(s.replace(' ', 'T')); return isNaN(d) ? s : `${d.getDate()}/${d.getMonth() + 1}`; };
/* gráfico de línea (una serie) con cruz y tooltip al pasar el ratón */
function lineChart(pts, opts){
  const W = 640, H = 200, P = {l: 44, r: 16, t: 14, b: 26};
  if (pts.length < 2) return `<div class="empty" style="padding:22px">${esc(opts.empty || 'Aún no hay datos suficientes.')}</div>`;
  const ys = pts.map(p => p.y), lo = Math.floor((Math.min(...ys) - 20) / 50) * 50, hi = Math.ceil((Math.max(...ys) + 20) / 50) * 50;
  const X = i => P.l + (W - P.l - P.r) * (pts.length === 1 ? 0.5 : i / (pts.length - 1)), Y = v => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo || 1));
  const step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
  let g = '';
  for (let v = lo; v <= hi; v += step) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${P.l - 8}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  const ticks = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  for (const i of [...new Set(ticks)]) g += `<text x="${X(i)}" y="${H - 6}" class="ax" text-anchor="middle">${esc(pts[i].xl)}</text>`;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${d}L${X(pts.length - 1).toFixed(1)},${H - P.b}L${X(0).toFixed(1)},${H - P.b}Z`;
  const last = pts[pts.length - 1];
  const id = 'c' + Math.random().toString(36).slice(2, 8);
  setTimeout(() => wireChart(id, pts.map((p, i) => ({x: X(i), y: Y(p.y), tip: p.tip})), W), 0);
  return `<div class="chart" id="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label)}">${g}
    <path d="${area}" class="ar"/><path d="${d}" class="ln"/>
    <circle cx="${X(pts.length - 1)}" cy="${Y(last.y)}" r="4.5" class="dot"/>
    <text x="${X(pts.length - 1) - 8}" y="${Y(last.y) - 10}" class="lbl" text-anchor="end">${Math.round(last.y)}</text>
    <line class="xh" y1="${P.t}" y2="${H - P.b}" x1="-10" x2="-10"/><circle class="hd" r="5" cx="-10" cy="-10"/></svg><div class="ctip"></div></div>`;
}
function wireChart(id, pts, W){
  const el = document.getElementById(id); if (!el) return;
  const svg = el.querySelector('svg'), xh = svg.querySelector('.xh'), hd = svg.querySelector('.hd'), tip = el.querySelector('.ctip');
  svg.addEventListener('mousemove', e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
    let k = 0; for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - x) < Math.abs(pts[k].x - x)) k = i;
    const p = pts[k];
    xh.setAttribute('x1', p.x); xh.setAttribute('x2', p.x); hd.setAttribute('cx', p.x); hd.setAttribute('cy', p.y);
    tip.innerHTML = p.tip; tip.style.display = 'block';
    const px = p.x * r.width / W; tip.style.left = Math.min(Math.max(8, px - 90), r.width - 190) + 'px'; tip.style.top = (p.y * r.height / 200 - 70) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; xh.setAttribute('x1', -10); xh.setAttribute('x2', -10); hd.setAttribute('cx', -10); });
}
/* columnas por semana (una serie) */
function colChart(rows, key, opts){
  const W = 640, H = 180, P = {l: 36, r: 10, t: 16, b: 26};
  const vals = rows.map(r => r[key]);
  if (!vals.some(v => v !== null)) return `<div class="empty" style="padding:22px">${esc(opts.empty)}</div>`;
  const bw = (W - P.l - P.r) / rows.length, Y = v => P.t + (H - P.t - P.b) * (1 - v / 100);
  let g = '';
  for (const v of [0, 50, 100]) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${P.l - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  rows.forEach((r, i) => {
    const v = r[key], x = P.l + i * bw + bw / 2, w = Math.min(24, bw - 6);
    if (i % 2 === 0 || i === rows.length - 1) g += `<text x="${x}" y="${H - 6}" class="ax" text-anchor="middle">${fmtD(r.week)}</text>`;
    if (v === null) return;
    const y = Y(v), h = H - P.b - y, rr = Math.min(4, h);
    g += `<g class="bar"><title>Semana del ${fmtD(r.week)}: ${v} puntos de media en ${r[opts.n]} ${opts.unit}</title>
      <rect x="${x - bw / 2}" y="${P.t}" width="${bw}" height="${H - P.t - P.b}" class="hit"/>
      <path d="M${x - w / 2},${H - P.b}V${y + rr}Q${x - w / 2},${y} ${x - w / 2 + rr},${y}H${x + w / 2 - rr}Q${x + w / 2},${y} ${x + w / 2},${y + rr}V${H - P.b}Z" class="cb"/></g>`;
  });
  const lastI = rows.map(r => r[key] !== null).lastIndexOf(true);
  if (lastI >= 0) g += `<text x="${P.l + lastI * bw + bw / 2}" y="${Y(rows[lastI][key]) - 6}" class="lbl" text-anchor="middle">${rows[lastI][key]}</text>`;
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label)}">${g}</svg></div>`;
}
function drawProgress(P){
  const S = P.summary || {}, wk = P.weeks || [], cur = wk[wk.length - 1] || {};
  const sign = x => x > 0 ? `<em class="up">+${x}</em>` : x < 0 ? `<em class="down">${x}</em>` : '<span class="muted">=</span>';
  const qLast = (P.quiz || []).filter(q => q.pct !== null).slice(-1)[0];
  let h = `<div class="tiles">
    <div class="tile"><span>Rating táctico</span><b>${S.tactico ? S.tactico.r : 1500}</b><small>${sign(S.tactico ? S.tactico.week : 0)} esta semana · ${S.tactico ? S.tactico.n : 0} decisiones</small></div>
    <div class="tile"><span>Rating de team preview</span><b>${S.preview ? S.preview.r : 1500}</b><small>${sign(S.preview ? S.preview.week : 0)} esta semana · ${S.preview ? S.preview.n : 0} selecciones</small></div>
    <div class="tile"><span>Esta semana</span><b>${cur.n || 0}</b><small>ejercicios${cur.pts !== null && cur.pts !== undefined ? ` · ${cur.pts} puntos de media` : ''}</small></div>
    <div class="tile"><span>Velocidades y daños</span><b>${qLast ? qLast.pct + ' %' : '–'}</b><small>${qLast ? `acierto la semana del ${fmtD(qLast.week)}` : 'sin respuestas aún'}</small></div></div>`;
  const rp = (P.ratings || {});
  const mk = list => list.map((x, i) => ({y: x.r, xl: fmtD(x.t), tip: `<b>${Math.round(x.r)}</b> · ${esc(x.t)}<br>dificultad ${x.d} · ${x.p} puntos`}));
  h += `<div class="pgrid"><div class="pchart"><h4>Rating táctico</h4>${lineChart(mk(rp.tactico || []), {label: 'Rating táctico por decisión', empty: 'Haz algunas decisiones (críticas o cualquier ejercicio) y verás tu curva.'})}</div>
    <div class="pchart"><h4>Rating de team preview</h4>${lineChart(mk(rp.preview || []), {label: 'Rating de team preview por selección', empty: 'Haz algunos team preview completos y verás tu curva.'})}</div></div>`;
  h += `<div class="pgrid"><div class="pchart"><h4>Puntos medios por semana · posiciones</h4>${colChart(wk, 'pts', {n: 'npos', unit: 'ejercicios', label: 'Puntos medios por semana en posiciones', empty: 'Sin ejercicios en las últimas 12 semanas.'})}</div>
    <div class="pchart"><h4>Puntos medios por semana · team preview</h4>${colChart(wk, 'preview', {n: 'npv', unit: 'team previews', label: 'Puntos medios por semana en team preview', empty: 'Sin team previews en las últimas 12 semanas.'})}</div></div>`;
  const cats = (P.cats || []).slice().sort((a, b) => (a.now ?? 101) - (b.now ?? 101));
  h += `<div class="pchart"><h4>Por tipo de decisión · últimas 4 semanas frente a las 4 anteriores</h4><table class="ptab"><tr><th>Decisión</th><th>Ahora</th><th>Antes</th><th>Cambio</th></tr>` +
    cats.map(c => `<tr><td>${esc(c.label)}</td><td>${c.now !== null ? `<b>${c.now} %</b> <small class="muted">(${c.nNow})</small>` : '<span class="muted">–</span>'}</td>
      <td>${c.before !== null ? `${c.before} % <small class="muted">(${c.nBefore})</small>` : '<span class="muted">–</span>'}</td>
      <td>${c.now !== null && c.before !== null ? sign(c.now - c.before) : '<span class="muted">–</span>'}</td></tr>`).join('') + '</table></div>';
  const userPart = h; h = '';          // a partir de aquí, el estado técnico de la app (plegado al final)
  const J = P.juez, JN = {vivos: 'Pokémon vivos', ps: 'vida restante', estados: 'estados alterados', 'ataque+': 'subidas de ataque', 'velocidad+': 'subidas de velocidad',
    'defensa+': 'subidas de defensa', viento_afin: 'Viento Afín', espacio_raro: 'Espacio Raro a favor', pantallas: 'pantallas', mega_por_usar: 'Mega por usar',
    en_campo: 'Pokémon en el campo', mas_rapido: 'ser más rápido en el campo', amenaza_ko: 'amenazar KO primero',
    quemado_fisico: 'atacante físico quemado', paralizado: 'paralizado', dormido: 'dormido/congelado', envenenado: 'envenenado',
    pantallas_util: 'pantallas útiles', banda_intacta: 'Banda Focus intacta', baya: 'baya sin usar', intimidate_banco: 'Intimidate en el banquillo',
    fakeout_banco: 'Fake Out en el banquillo', redireccion: 'redirección', clima_campo: 'clima/campo a favor', amenaza_banco: 'amenaza KO desde el banquillo',
    ps_mejor: 'vida del más sano', presion: 'presión en el campo', presion_banco: 'presión desde el banquillo'};
  if (J) {
    const m = J.metricas || {}, nw = m.nuevo || {}, old = m.anterior_calibrado || {};
    h += `<div class="pchart"><h4>Juez aprendido de repeticiones</h4><p style="margin:0 0 8px">${J.activo ? '✔ <b>Activo</b>' : '✖ <b>No activo</b> (no mejoraba lo bastante o faltan datos): se usa el juez de siempre'} · aprendido el ${esc(J.fecha || '')} con ${m.posiciones || 0} posiciones de ${m.partidas || 0} partidas.
      Predice quién gana con un acierto del <b>${Math.round(100 * (nw.acierto || 0))} %</b> (el de siempre, ${Math.round(100 * (old.acierto || 0))} %) en partidas que no usó para aprender.</p>
      ${J.fases ? `<table class="ptab"><tr><th>Fase</th><th>Juez de siempre</th><th>Lo que corrige el aprendizaje</th></tr>${['inicio', 'medio', 'final'].map(k => { const f = J.fases[k] || {}; return `<tr><td>${k}</td><td><b>×${(f.a || 0).toFixed(2)}</b></td><td><small>${(f.pesos || []).slice(0, 5).map(x => `${esc(JN[x.n] || x.n)} ${x.w >= 0 ? '+' : ''}${x.w.toFixed(2)}`).join(' · ') || 'nada (los datos no lo justifican)'}</small></td></tr>`; }).join('')}</table>`
        : `<table class="ptab"><tr><th>Lo que más pesa para ganar</th><th>Peso</th></tr>${(J.pesos || []).slice(0, 8).map(x => `<tr><td>${esc(JN[x.n] || x.n)}</td><td><b>${x.w >= 0 ? '+' : ''}${x.w.toFixed(2)}</b></td></tr>`).join('')}</table>`}</div>`;
  }
  const CB = P.calibracion;
  h += `<div class="pchart"><h4>Fiabilidad del análisis</h4>` + (CB ? `<p style="margin:0 0 8px">Última calibración (${esc(CB.fecha)}): en <b>${CB.decisiones}</b> decisiones de ${CB.replays} repeticiones de jugadores fuertes, la app da por buenas el <b>${CB.acuerdo} %</b> (y aceptables otro ${CB.aceptables} %).</p>` +
      `<table class="ptab"><tr><th>Decisión</th><th>Casos</th><th>Acuerdo con ellos</th></tr>${(CB.categorias || []).map(c => `<tr><td>${esc(c.label)}</td><td>${c.n}</td><td><b>${c.acuerdo} %</b></td></tr>`).join('')}</table>` +
      '<p class="note">Donde el acuerdo es bajo, fíate menos del veredicto de la app en ese tipo de decisión.</p>' + calibBankHTML(CB)
    : '<p class="muted" style="margin:0">Aún no has calibrado la app. Ejecuta <b>mantenimiento.bat</b> (opción 1 o 5) con internet: analiza repeticiones públicas de jugadores con rating alto y te dice en qué tipo de decisión la app coincide más o menos con ellos.</p>') + '</div>';
  const XP = P.experiencia;
  if (XP && XP.metricas) {
    const m = XP.metricas, fmt = r => r ? ['hoja', 'ladder', 'eval'].map(k => `${r.acuerdo[k] ?? '–'} %`).join(' · ') : '–';
    h += `<div class="pchart"><h4>Experiencia (${esc(XP.fecha || '')})</h4><p style="margin:0 0 6px">Aprendida de <b>${m.decisiones}</b> decisiones de jugadores fuertes: acierta la jugada exacta de cada Pokémon el <b>${Math.round(100 * m.prueba.acierto)} %</b> de las veces en partidas que no vio (el criterio heurístico de antes: ${Math.round(100 * m.heuristico.acierto)} %).
      ${XP.activo ? `<b>Activa</b> en el análisis (β ${XP.beta}${XP.rescate ? `, rescate ${XP.rescate.perdida}/${Math.round(100 * XP.rescate.p)} %` : ''}).` : 'No activa en el veredicto (no mejoraba en todos los bancos): se muestra sólo como información.'}</p>
      ${XP.base ? `<p class="note">Acuerdo (con hojas · ladder · evaluación): sin experiencia ${fmt(XP.base)}${XP.elegido ? ` → con ella ${fmt(XP.elegido)}` : ''}. El ganador lo predice en el ${XP.base.resultado} % de ${XP.base.partidas} partidas${XP.elegido ? ` (con ella, ${XP.elegido.resultado} %)` : ''}.</p>` : ''}</div>`;
  }
  const EX = P.experimentos;
  if (EX && (EX.variantes || []).length) {
    const cell = r => r ? `${r.acuerdo} % <small class="muted">(${r.neto >= 0 ? '+' : ''}${r.neto})</small>` : '<span class="muted">–</span>';
    h += `<div class="pchart"><h4>Último experimento automático (${esc(EX.fecha || '')})</h4><p style="margin:0 0 8px">Versión de partida: <b>${EX.base_hoja} %</b> de acuerdo (banco con hojas).
      ${EX.elegido ? `Se quedó: <b>${esc(EX.elegido.join(', '))}</b>.` : 'Ninguna variante mejoró en los dos bancos: todo sigue igual.'} Entre paréntesis, decisiones netas ganadas frente a la versión actual.</p>
      <table class="ptab"><tr><th>Variante</th><th>Con hojas</th><th>Ladder</th></tr>${EX.variantes.map(v => `<tr><td>${esc(v.desc || v.nombre)}</td><td>${cell(v.hoja)}</td><td>${cell(v.ladder)}</td></tr>`).join('')}</table></div>`;
  }
  const RV = P.revision;
  if (RV && RV.total) {
    h += `<div class="pchart"><h4>Tu revisión de la app</h4><p style="margin:0 0 8px">Has juzgado <b>${RV.total}</b> desacuerdos con jugadores de 1500+: tenía razón la app en <b>${RV.counts.app}</b>, el jugador en <b>${RV.counts.jugador}</b>, valían las dos en <b>${RV.counts.ambas}</b> y no lo sabías en ${RV.counts.nose}.` +
      (RV.app_ok != null ? ` Cuando la app dice «error», acierta el <b>${RV.app_ok} %</b> de las veces.` : '') +
      (RV.estimate != null ? ` Precisión real estimada de la app: <b>${RV.estimate} %</b> de las jugadas bien juzgadas.` : '') + '</p>' +
      ((RV.cats || []).length ? `<table class="ptab"><tr><th>Decisión</th><th>Revisadas</th><th>La app tenía razón</th></tr>${RV.cats.map(c => `<tr><td>${esc(c.label)}</td><td>${c.n}</td><td><b>${c.app} %</b></td></tr>`).join('')}</table>` : '') + '</div>';
    const PR = RV.prueba;
    if (PR && PR.grupos) {
      const fila = (nombre, g) => {
        const c = PR.grupos[g] || {};
        return `<tr><td>${nombre}</td>` + (!((c.n_jugador || 0) + (c.n_app || 0)) ? '<td colspan="2"><span class="muted">sin revisar todavía</span></td>'
          : `<td>${c.n_jugador ? `<b>${c.falsos} de ${c.n_jugador}</b>` : '–'}</td><td>${c.n_app ? `${c.aciertos} de ${c.n_app}` : '–'}</td>`) + '</tr>';
      };
      const CL = P.calibracion_limpio, LP = RV.limpio || {};
      h += `<div class="pchart"><h4>Errores falsos de la app</h4>
        <table class="ptab"><tr><th>Casos que has revisado</th><th>Errores falsos</th><th>Aciertos de la app</th></tr>` +
        fila('<b>Examen</b> (partidas nuevas)', 'examen') + fila('Ajuste (partidas nuevas)', 'ajuste') +
        fila('Revisión de octubre <small class="muted">(orientativa)</small>', 'octubre') + '</table>' +
        (CL ? `<p style="margin:8px 0 0">Banco limpio (${esc(CL.fecha || '')}): la app da por buenas el <b>${CL.acuerdo} %</b> de las jugadas de 1500+ · ${CL.decisiones} decisiones.</p>`
            : '<p style="margin:8px 0 0">Aún no has medido el banco limpio: <code>mantenimiento.bat</code>, opción 9.</p>') +
        (LP.pendientes ? `<p style="margin:4px 0 0">Te quedan <b>${LP.pendientes}</b> desacuerdos por revisar en «Revisar la app».</p>` : '') +
        ((PR.historial || []).length > 1 ? `<table class="ptab"><tr><th>Prueba del</th><th>Examen</th><th>Ajuste y octubre</th><th>Aciertos de la app</th></tr>${PR.historial.slice().reverse().map(x => `<tr><td>${esc(x.fecha)}</td><td>${x.grupos && (x.grupos.examen.n_jugador + x.grupos.examen.n_app) ? x.grupos.examen.falsos + ' / ' + x.grupos.examen.n_jugador : '–'}</td><td>${x.falsos} / ${x.n_jugador}</td><td>${x.aciertos} / ${x.n_app}</td></tr>`).join('')}</table>` : '') +
        '<p class="note">La cifra que vale es la del examen: son partidas que nunca se han usado para ajustar la app. Un «error falso» es una jugada en la que diste la razón al jugador (o a los dos) y la app dice «error»; un acierto, una en la que se la diste a ella. Lo que revisas cuenta al momento' + ((PR.historial || []).length > 1 ? '; la segunda tabla es cada prueba completa (rutina mensual y experimentos)' : '') + '.</p></div>';
    } else if (PR) h += `<div class="pchart"><h4>Prueba con tu revisión (${esc(PR.fecha || '')})</h4><p style="margin:0 0 8px">Con el criterio actual, de las <b>${PR.n_jugador}</b> decisiones en las que diste la razón al jugador (o a los dos), la app aún marca <b>${PR.falsos}</b> como error (errores falsos). De las <b>${PR.n_app}</b> en las que le diste la razón a ella, mantiene <b>${PR.aciertos}</b>.</p>` +
      ((PR.historial || []).length > 1 ? `<table class="ptab"><tr><th>Fecha</th><th>Errores falsos</th><th>Aciertos de la app</th></tr>${PR.historial.slice().reverse().map(x => `<tr><td>${esc(x.fecha)}</td><td>${x.falsos} / ${x.n_jugador}</td><td>${x.aciertos} / ${x.n_app}</td></tr>`).join('')}</table>` : '') +
      '<p class="note">Un cambio del criterio es bueno si baja los errores falsos sin perder aciertos de la app. Se repite en la rutina mensual y en los experimentos.</p></div>';
  }
  const tech = h; h = userPart;
  if ((P.sesiones || []).length) h += `<div class="pchart"><h4>Sesiones de entrenamiento</h4><table class="ptab"><tr><th>Fecha</th><th>Min.</th><th>Bloques</th><th>Fallos</th><th>Rating táctico</th></tr>` +
    P.sesiones.slice().reverse().map(r => `<tr><td>${esc(r.fecha)}${r.incompleta === '1' ? ' <small class="muted">(incompleta)</small>' : ''}</td><td>${esc(r.minutos)}</td><td><small>${esc(r.bloques)}</small></td><td>${esc(r.fallos)}</td><td>${sign(Math.round(+r.dTactico || 0))}</td></tr>`).join('') + '</table></div>';
  if ((P.partidas || []).length) h += `<div class="pchart"><h4>Partidas analizadas</h4><table class="ptab"><tr><th>Fecha</th><th>Rival</th><th>Resultado</th><th>Precisión</th></tr>` +
    P.partidas.slice().reverse().slice(0, 10).map(r => `<tr><td>${esc(r.fecha)}</td><td>${esc(r.rival)}</td><td>${esc(r.resultado || '–')}</td><td><b>${esc(r.precision)}</b></td></tr>`).join('') + '</table></div>';
  const CBs = P.calibracion;
  h += `<details class="sec appstate" style="margin-top:18px"><summary>Estado de la app<small>${CBs && CBs.acuerdo != null ? `acuerdo con 1500+: ${CBs.acuerdo} %` : 'calibración, juez y experimentos'}</small></summary><div class="body"><div class="row" style="margin:0 0 12px"><button class="btn" data-go="revision">⚖ Revisar desacuerdos de la app</button><span class="muted" style="font-size:12px">Jugadas de 1500+ que la app marca como error: tú decides quién tiene razón.</span></div>${tech}</div></details>`;
  $('#prog').innerHTML = h;
}

// evolución con el banco de prueba fijo: las únicas calibraciones comparables entre sí
function calibBankHTML(CB){
  const bt = h => h.banco === true ? 'ladder' : h.banco;
  const cur = bt(CB) || 'hoja';
  const all = (CB.historial || []).concat([CB]).filter(h => h && bt(h) === cur);
  if (!all.length) return '<p class="note">Consejo: calibra con el banco fijo (<b>mantenimiento.bat</b>, opción 5) para poder comparar jueces de verdad.</p>';
  return `<h4 style="margin-top:14px">Con el banco de prueba fijo ${cur === 'hoja' ? 'con hojas abiertas (como en torneo)' : 'de ladder (sin hojas)'} · comparables</h4><table class="ptab"><tr><th>Fecha</th><th>Juez</th><th>Acuerdo</th><th>+ aceptables</th></tr>` +
    all.map(h => `<tr><td>${esc(h.fecha || '')}</td><td>${esc(h.juez || '')}</td><td><b>${h.acuerdo} %</b></td><td>${h.aceptables != null ? (Math.round(10 * (h.acuerdo + h.aceptables)) / 10) + ' %' : '–'}</td></tr>`).join('') + '</table>';
}


/* ---------------- inicio: la sesión de hoy y cómo vas ---------------- */
function homeIcon(k){ const sv = document.querySelector(`#rail .nav[data-kind="${k}"] svg`); return sv ? sv.outerHTML : ''; }
function sparkline(vals){
  if (!vals || vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), sp = Math.max(1, hi - lo);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 300).toFixed(1)},${(36 - (v - lo) / sp * 30).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 300 40" preserveAspectRatio="none" role="img" aria-label="Evolución del rating"><polyline points="${pts}"/></svg>`;
}
async function showHome(){
  clearTimeout(POLL); clearTimeout(RPPOLL);  showQuizMode(false); showPlanMode(false); showReplayMode(false); showProgress(false);
  showSessionCard(false);
  for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#progCard']) $(id).style.display = 'none';
  document.body.classList.add('home');
  const box = $('#homeCard'); box.style.display = '';
  markNav('inicio');
  setStatus('');
  let h = {}, w = {};
  try { [h, w] = await Promise.all([api('/api/history'), api('/api/weak').catch(() => ({}))]); } catch(e){}
  const rt = (h.rating || {}).tactico, pend = (h.repaso || {}).pendientes || 0, worst = w.peor, ra = h.racha || {};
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
    <div class="hero">
      <div class="hero-l"><span class="kicker">Sesión de hoy · unos 15 min</span><h3>${pend ? `Empieza por tus ${Math.min(pend, 4)} errores pendientes` : 'Entrena lo que más cuenta'}</h3>
        <ol class="hplan">${plan.map(([k, n]) => `<li><b>${n}</b><span>${esc(STR[k] || SESS_NAMES[k])}</span></li>`).join('')}</ol></div>
      <button class="btn primary hgo" data-go="sesion">Empezar <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
    </div>
    <div class="htiles">
      <div class="htile"><span>Rating táctico</span><div><b class="cnt" data-to="${rt ? rt.r : ''}">${rt ? rt.r : '–'}</b>${rt && rt.week ? `<em class="${rt.week > 0 ? 'up' : 'down'}">${rt.week > 0 ? '+' : ''}${rt.week} esta semana</em>` : ''}</div>${sparkline(h.ratingHist)}</div>
      <button class="htile act" data-go="repaso"><span>Errores por repasar</span><div><b>${pend}</b></div><small>${pend ? 'Repasar ahora ▸' : 'Al día'}</small></button>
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
    </div>
    <button class="hreplay" data-go="replay">${homeIcon('replay')}<span><b>¿Has jugado hoy? Analiza tu última partida</b><small>Pega la repetición: tus errores reales van a «Repasar errores» y a tu punto débil.</small></span><em>Pegar ▸</em></button>`;
  for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => goNav(b.dataset.go);
  wireWeak(box);
  countUp(box.querySelector('.cnt'), +(rt && rt.r));
  $('#eqNew').onclick = () => addTeamForm(box);
  $('#eqChange').onclick = () => { $('#team').focus(); $('#team').showPicker && $('#team').showPicker(); };
  try {
    const t = await api('/api/team?path=' + encodeURIComponent($('#team').value));
    $('#eqMons').innerHTML = '';
    for (const n of t.pokemon || []) { const d = document.createElement('div'); d.className = 'eqm'; d.appendChild(iconImg(monFromName(n))); d.insertAdjacentHTML('beforeend', `<span>${esc(n)}</span>`); $('#eqMons').appendChild(d); }
  } catch(e){}
}
/* ---------------- puntos débiles y ejercicios dirigidos ---------------- */
let FOCUS = null;
try { FOCUS = localStorage.getItem('vgclab.focus') || null; } catch(e){}
function weakHTML(w){
  let h = '';
    if (w.peor) h += `<div class="wk-rec">🎯 Tu punto más débil ahora mismo: <b>${esc(w.peor.label)}</b> (aciertas el ${w.peor.pct} % de ${w.peor.n} situaciones). <button class="btn primary" data-cat="${w.peor.cat}" style="margin-left:8px;padding:5px 12px">Entrenarlo</button></div>`;
    else h += '<div class="wk-rec">Aún hay pocos datos: haz ejercicios o analiza partidas y aquí verás en qué fallas más.</div>';
    const cats = w.categorias.slice().sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    for (const c of cats) {
      const col = c.pct === null ? 'var(--dim)' : c.pct >= 80 ? 'var(--good)' : c.pct >= 60 ? 'var(--ok)' : 'var(--bad)';
      const trend = c.reciente !== null && c.pct !== null && c.n >= 15 ? (c.reciente > c.pct + 4 ? ' ↗' : c.reciente < c.pct - 4 ? ' ↘' : '') : '';
      h += `<div class="wk-row"><div><b>${esc(c.label)}</b><div class="n">${c.n} situaciones · ${c.errores} fallos</div></div>
        <div class="bar2"><i style="width:${c.pct ?? 0}%;background:${col}"></i></div>
        <div style="font-weight:700;color:${col}">${c.pct === null ? '–' : c.pct + ' %'}${trend}</div>
        <div><button class="btn" data-cat="${c.cat}">Entrenar</button></div></div>`;
    }
    h += '<p class="note">Cada decisión se clasifica según lo que interviene (proteger, Fake Out, foco, Mega…). Cuenta como acierto si tu jugada era buena o coincidía con la mejor en esa parte. Incluye ejercicios, repasos y partidas analizadas (últimas 400 anotaciones). ↗ ↘: tendencia de las 15 más recientes.</p>';
  return h;
}
function wireWeak(box){ for (const b of box.querySelectorAll('[data-cat]')) b.onclick = () => trainFocus(b.dataset.cat); }
function trainFocus(cat){
  FOCUS = cat; try { localStorage.setItem('vgclab.focus', cat); } catch(e){}
  $('#kind').value = 'focus';
  newExercise();
}
function catsHTML(cats){
  if (!cats || !cats.length) return '';
  return '<div class="cats">' + cats.map(c => `<span class="${c.ok ? 'y' : 'n'}" title="Categoría de la decisión">${c.ok ? '✓' : '✗'} ${esc(c.label)}</span>`).join('') + '</div>';
}

/* ---------------- fichas de plan por cruce ---------------- */
let PLAN = null, PLANPOLL = null, NOTESAVE = null;
function showPlanMode(on){
  $('#planCard').style.display = on ? 'block' : 'none';
  if (on) for (const id of ['#fieldCard', '#controlsCard', '#resultCard', '#quizCard', '#replayCard']) $(id).style.display = 'none';
}
async function enterPlan(){
  clearTimeout(RPPOLL);  showPlanMode(true);
  setStatus('Elige un rival concreto arriba y pulsa «Abrir / generar ficha».');
  loadPlanList();
  if (PLAN) drawPlan(PLAN);
}
async function loadPlanList(){
  try {
    const l = await api('/api/plan/list');
    $('#planSaved').innerHTML = l.fichas.length ? '<span class="muted" style="font-size:12px;align-self:center">Fichas guardadas:</span>' +
      l.fichas.map(f => `<span class="chip" data-key="${esc(f.key)}" title="${esc(f.teamName)} · ${esc(f.fecha)}">${f.notas ? '📝 ' : ''}${esc(f.rivalName)}</span>`).join('') : '';
    for (const c of document.querySelectorAll('#planSaved [data-key]')) c.onclick = async () => {
      try { const r = await api('/api/plan/get', {key: c.dataset.key}); PLAN = r.ficha; drawPlan(PLAN); } catch(e){ setStatus('⚠ ' + esc(e.message)); }
    };
  } catch(e){}
}
async function startPlan(refresh){
  clearTimeout(PLANPOLL);
  $('#planBody').innerHTML = '<div class="empty"><span class="spin" style="display:inline-block"></span> Preparando la ficha…</div>';
  try {
    const r = await api('/api/plan/start', {team: $('#team').value, rival: $('#rival').value, refresh: !!refresh});
    if (r.ready) { PLAN = r.ficha; drawPlan(PLAN); return; }
    const poll = async () => {
      try {
        const p = await api('/api/plan/progress?id=' + r.id);
        if (p.ready) { PLAN = p.ficha; drawPlan(PLAN); loadPlanList(); setStatus('Ficha lista y guardada.'); return; }
        $('#planBody').innerHTML = `<div class="empty">Simulando cada lead tuyo contra sus leads probables… ${p.done}/${p.total}<div class="prog"><i style="width:${p.total ? 100 * p.done / p.total : 0}%"></i></div></div>`;
        PLANPOLL = setTimeout(poll, 1200);
      } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
    };
    poll();
  } catch(e){ $('#planBody').innerHTML = `<div class="rv bad">⚠ ${esc(e.message)}</div>`; }
}
function teamIcons(cards, idx){
  const d = document.createElement('div'); d.className = 'pl-team';
  (idx ? idx.map(i => cards[i]) : cards).forEach(c => { if (!c) return; const im = iconImg(c); im.title = c.name; d.appendChild(im); });
  return d;
}
function drawPlan(f){
  const b = $('#planBody'); b.innerHTML = '';
  const fmt2 = v => (v >= 0 ? '+' : '') + v.toFixed(2);
  const head = document.createElement('div'); head.className = 'pl-head';
  head.appendChild(teamIcons(f.ours)); head.insertAdjacentHTML('beforeend', '<span class="vs">VS</span>'); head.appendChild(teamIcons(f.theirs));
  head.insertAdjacentHTML('beforeend', `<div style="margin-left:auto;text-align:right"><b>${esc(f.teamName)}</b> vs <b>${esc(f.rivalName)}</b><br><small class="muted">${esc(f.fecha)} · modo realista</small></div>`);
  b.appendChild(head);
  // lead recomendado
  const best = document.createElement('div'); best.className = 'pl-sec';
  best.innerHTML = '<h4>Lead recomendado</h4>';
  const row = document.createElement('div'); row.className = 'pl-best';
  row.appendChild(teamIcons(f.ours, f.best.pair));
  row.insertAdjacentHTML('beforeend', `<div class="big">${esc(f.best.label)}<small>Atrás: ${esc(f.best.back)} · valor medio ${fmt2(f.best.q)}</small></div>`);
  best.appendChild(row);
  best.insertAdjacentHTML('beforeend', `<ul class="pl-list" style="margin-top:8px">${f.plan.slice(1).map(l => `<li>${md(l)}</li>`).join('')}</ul>`);
  b.appendChild(best);
  // la mejor selección de 4 (lead + atrás), con sus debilidades
  if (f.selection) {
    const S = f.selection, sel = document.createElement('div'); sel.className = 'pl-sec';
    sel.innerHTML = `<h4>Selección de 4 recomendada</h4><div class="pl-best"><div class="big">${esc(S.lead)} · atrás ${esc(S.back)}<small>gana el ${Math.round(S.win * 100)} % de las partidas simuladas · turno 1 ${fmt2(S.leadValue)}</small></div></div>` +
      (S.weak.length ? `<ul class="pl-list" style="margin-top:8px">${S.weak.map(w => `<li>Sin respuesta 1 contra 1: <b>${esc(w.foe)}</b> (lo trae el ${Math.round(w.p * 100)} %)${w.beats.length ? `, gana a ${esc(w.beats.join(', '))}` : ''}: júgalo en pareja.</li>`).join('')}</ul>`
                     : '<p class="muted" style="margin:8px 0 0;font-size:12.5px">Todo lo que suele traer tiene respuesta 1 contra 1 en estos 4.</p>') +
      `<table style="margin-top:8px"><tr><th>Otras buenas</th><th>Victorias</th></tr>${S.top.slice(1).map(o => `<tr><td>${esc(o.lead)} · atrás ${esc(o.back)}</td><td>${Math.round(o.win * 100)} %</td></tr>`).join('')}</table>`;
    b.appendChild(sel);
  }
  // contra cada lead suyo
  let h = '<div class="pl-sec"><h4>Contra sus leads probables</h4><table><tr><th>Su lead</th><th>Prob.</th><th>Tu mejor lead ahí</th><th>Valor</th><th title="Con el lead recomendado">Con el recomendado</th></tr>';
  for (const x of f.vsLeads) h += `<tr><td>${esc(x.label)}<div class="tags2">${x.tags.slice(0,2).map(t=>`<span>${esc(t)}</span>`).join('')}</div></td><td>${Math.round(x.p*100)} %</td>
    <td><b>${esc(x.best)}</b><br><small class="muted">atrás: ${esc(x.bestBack)}</small></td><td>${fmt2(x.bestValue)}</td><td>${fmt2(x.generalValue)}</td></tr>`;
  h += '</table></div>';
  // amenazas y respuestas
  h += '<div class="pl-grid"><div class="pl-sec"><h4>Sus amenazas</h4><ul class="pl-list">' + f.threats.map(t =>
    `<li><b>${esc(t.foe)}</b>${t.move ? ` (${esc(t.move)})` : ''}: ~${Math.min(t.pct, 100)} % a tu ${esc(t.target)}${t.hits ? ` · golpe grave a ${t.hits} de los tuyos` : ''}</li>`).join('') + '</ul></div>';
  h += '<div class="pl-sec"><h4>Tus respuestas</h4><ul class="pl-list">' + f.answers.map(a =>
    `<li><b>${esc(a.foe)}</b>: tu ${esc(a.mon)}${a.move ? ` con ${esc(a.move)}` : ''} ~${Math.min(a.pct, 100)} %${a.pct < 40 ? ' <span style="color:var(--bad)">· difícil de dañar</span>' : ''}</li>`).join('') + '</ul></div></div>';
  // velocidades
  h += '<div class="pl-sec"><h4>Velocidades</h4><table class="pl-spd"><tr><th>Pokémon</th><th>Velocidad</th><th></th></tr>' + f.speeds.map(r =>
    `<tr class="${r.side === 'ours' ? 'o' : 't'}"><td>${r.side === 'ours' ? 'Tu ' : 'Su '}${esc(r.name)}</td><td>${r.exact !== null ? r.exact : `${r.min}–${r.max}`}</td><td class="muted">${esc(r.nature || '')}${r.scarf ? ' · Choice Scarf' : ''}${r.side !== 'ours' ? ' · 0–32 SP' : ''}</td></tr>`).join('') +
    '</table><p class="note">Ordenadas de más rápida a más lenta. Lo tuyo es exacto; lo suyo, el rango según su naturaleza (su hoja) y de 0 a 32 SP. Con Viento Afín se dobla; con Espacio Raro, el orden se invierte.</p></div>';
  // notas
  h += `<div class="pl-sec"><h4>Mis notas</h4><textarea id="planNotes" placeholder="Tu plan con tus palabras: qué vigilar, qué hacer el turno 1, cómo cerrar la partida…">${esc(f.notes || '')}</textarea><div class="muted noprint" id="notesState" style="font-size:11.5px;margin-top:4px">Se guardan solas.</div></div>`;
  b.insertAdjacentHTML('beforeend', h);
  $('#planNotes').oninput = () => {
    clearTimeout(NOTESAVE); $('#notesState').textContent = 'Guardando…';
    NOTESAVE = setTimeout(async () => {
      try { await api('/api/plan/notes', {key: f.key, notes: $('#planNotes').value}); f.notes = $('#planNotes').value; $('#notesState').textContent = 'Guardado ✓'; }
      catch(e){ $('#notesState').textContent = '⚠ ' + e.message; }
    }, 700);
  };
}

async function loadHistory(){
  try {
    const h = await api('/api/history');
    const rp = h.repaso || {};
    let html = '';
    const rt = h.rating || {};
    if (rt.tactico) {
      const wk = x => x ? ` <em class="${x > 0 ? 'up' : 'down'}">${x > 0 ? '+' : ''}${x} esta semana</em>` : '';
      html += `<div class="chip rt"><div class="big"><b>${rt.tactico.r}</b><span>rating táctico</span></div>${rt.tactico.n} decisiones${wk(rt.tactico.week)}<br>Team preview <b class="sm">${rt.preview.r}</b> · ${rt.preview.n}${wk(rt.preview.week)}</div>`;
    }
    if (h.n) {
      const tipos = Object.entries(h.porTipo || {}).filter(([k, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join(' · ');
      html += `<div class="chip" title="Media por tipo: ${esc(tipos)}"><div class="big"><b>${h.ultimos20}</b><span>puntos de media</span></div>en tus últimos 20 ejercicios · ${h.n} en total (media ${h.media})</div>`;
    } else html += '<div class="chip">Aún no has hecho ejercicios: tu media aparecerá aquí.</div>';
    $('#hist').innerHTML = html;
    $('#repasoCnt').textContent = rp.pendientes ? rp.pendientes : '';
    $('#repasoCnt').title = rp.total ? `${rp.pendientes} pendientes de ${rp.total} guardados` : '';
  } catch(e){}
}
/* selectores de equipo por secciones: tus equipos, los de torneos (y ladder) y el resto de la regulación */
function fillTeams(teams){
  const REGN = ((document.querySelector('.brand small') || {}).textContent || '').replace(/^.*·\s*/, '');
  const GRUPOS = {mios: 'Tus equipos', torneo: `${REGN} · torneos y ladder`, otros: `${REGN} · más equipos`};
  for (const sel of [$('#team'), $('#rival')]) {
    const keep = sel.value;
    sel.querySelectorAll('optgroup').forEach(g => g.remove());
    const gs = {};
    for (const t of teams) {
      const g = t.grupo || 'otros';
      if (!gs[g]) { gs[g] = document.createElement('optgroup'); gs[g].label = GRUPOS[g] || g; sel.appendChild(gs[g]); }
      gs[g].appendChild(new Option((g === 'mios' && sel.id === 'team' ? '★ ' : '') + t.name, t.path));
    }
    if (keep && teams.some(t => t.path === keep)) sel.value = keep;
  }
}
/* añadir un equipo tuyo desde pokepast.es (o el texto de Showdown) */
function addTeamForm(box){
  const f = box.querySelector('#eqAdd');
  if (!f) return;
  f.innerHTML = `<textarea id="eqSrc" rows="3" placeholder="Enlace de pokepast.es (https://pokepast.es/…) o el equipo en texto de Showdown"></textarea>
    <div class="row"><input id="eqName" placeholder="Nombre (opcional)" maxlength="80"><button class="btn primary" id="eqGo">Añadir</button><button class="btn" id="eqCancel">Cancelar</button></div>
    <div id="eqMsg" class="muted"></div>`;
  f.hidden = false; $('#eqSrc').focus();
  $('#eqCancel').onclick = () => { f.hidden = true; f.innerHTML = ''; };
  $('#eqGo').onclick = async () => {
    const msg = $('#eqMsg'); $('#eqGo').disabled = true; msg.className = 'muted'; msg.textContent = 'Descargando y comprobando el equipo…';
    try {
      const r = await api('/api/team/add', {source: $('#eqSrc').value, nombre: $('#eqName').value});
      fillTeams((await api('/api/teams')).teams);
      $('#team').value = r.path; try { localStorage.setItem('vgclab.team', r.path); } catch(e){}
      setStatus(`Equipo añadido: <b>${esc(r.name)}</b>${r.notas && r.notas.length ? ' · ' + esc(r.notas.join('; ')) : ''}`);
      showHome();
    } catch(e){ msg.className = 'bad'; msg.textContent = e.message || String(e); $('#eqGo').disabled = false; }
  };
}

async function init(){
  const {teams} = await api('/api/teams');
  const mine = $('#team'), riv = $('#rival');
  const saved = (()=>{ try { return localStorage.getItem('vgclab.team'); } catch(e){ return null; } })();
  fillTeams(teams);
  $('.brand').onclick = () => goNav('inicio');
  if (saved && teams.some(t=>t.path===saved)) mine.value = saved;
  mine.onchange = () => { try { localStorage.setItem('vgclab.team', mine.value); } catch(e){} };
  $('#newBtn').onclick = () => {
    if (SESSION && SESSION.active) return sessionNext();
    newExercise();
  };
  $('#rpGo').onclick = startReplay;
  $('#planGo').onclick = () => startPlan(false);
  $('#planRefresh').onclick = () => startPlan(true);
  $('#planPrint').onclick = () => window.print();
  const readFile = f => { const fr = new FileReader(); fr.onload = () => { $('#rpSrc').value = fr.result; setStatus(`Archivo cargado: ${esc(f.name)}. Pulsa «Analizar partida».`); }; fr.readAsText(f); };
  $('#rpFile').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); };
  const rin = document.querySelector('.rp-in');
  rin.addEventListener('dragover', e => { e.preventDefault(); rin.classList.add('drag'); });
  rin.addEventListener('dragleave', () => rin.classList.remove('drag'));
  rin.addEventListener('drop', e => { e.preventDefault(); rin.classList.remove('drag'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
  for (const b of document.querySelectorAll('#phaseSeg .tgl')) b.onclick = () => {
    b.blur(); PHASE = b.dataset.ph; try { localStorage.setItem('vgclab.fase', PHASE); } catch(e){}
    if (SESSION && SESSION.active) SESSION.awaiting = false;
    $('#kind').value = PHASE; newExercise();
  };
  $('#tabMine').onclick = () => { SHEET_TAB = 0; try { localStorage.setItem('vgclab.sheetTab', 0); } catch(e){} showPane('sheet'); };
  $('#tabFoe').onclick = () => { SHEET_TAB = 1; try { localStorage.setItem('vgclab.sheetTab', 1); } catch(e){} showPane('sheet'); };
  $('#tabLog').onclick = () => showPane('log');
  new MutationObserver(() => { if (PANE !== 'log') $('#tabLog').classList.add('unread'); }).observe($('#log'), {childList: true, subtree: true});
  for (const b of document.querySelectorAll('#rail .nav')) b.onclick = () => goNav(b.dataset.kind);

  loadHistory();
  showHome();
  let ver = null;
  try { ver = (await api('/api/version')).version; } catch(e){}
  if (ver !== APP_VERSION) {
    const b = $('#oldbanner'); b.classList.add('on');
    b.textContent = 'La app que está abierta es una versión antigua. Cierra la ventana negra de app.bat (o todas, si hay varias) y vuelve a abrir app.bat.';
  }
}
fitStage();
// la ventana de arriba del modo doble pantalla sólo muestra el campo: no arranca la app
if (!document.documentElement.classList.contains('pantalla-arriba'))
  init().catch(e => setStatus('⚠ No puedo hablar con el servidor de la app: '+esc(e.message)));
