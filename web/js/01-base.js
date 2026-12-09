/* RooBot · utilidades, llamadas al servidor, RooBot, iconos de tipo y sprites. Los archivos de web/js se cargan en orden (ver index.html). */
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
const APP_VERSION = '54';
const OPT = {realistic: true};   // siempre como en torneo: del rival, sólo su hoja abierta
const FIRST_TURN_MOVES = ['fakeout', 'firstimpression', 'matblock'];

/* ajustes guardados en logs/ajustes.json (usuario de Showdown, reloj) */
let AJ = {reloj: true, showdown: [], sprites: 'animados', animaciones: true, fondo: 'bg-elite4drake.jpg'};
/* reloj de torneo: como en el juego, 45 s por turno y 90 s el team preview */
const RELOJ_S = {pos: 45, tp: 90};
let RELOJ = null;
function relojStart(tipo, alAcabar){
  relojStop();
  if (!AJ.reloj) return;
  const lim = RELOJ_S[tipo], t0 = performance.now(), id = {};
  RELOJ = {id, tipo, alAcabar};
  const tick = () => {
    if (!RELOJ || RELOJ.id !== id) return;
    const rest = Math.max(0, lim - (performance.now() - t0) / 1000);
    const el = document.querySelector('#reloj');
    if (el) { el.querySelector('i').style.width = (100 * rest / lim) + '%'; el.querySelector('b').textContent = Math.ceil(rest) + ' s'; el.classList.toggle('poco', rest <= 10); }
    if (rest <= 0) { RELOJ = null; alAcabar(); return; }
    RELOJ.h = setTimeout(tick, 200);
  };
  tick();
}
function relojStop(){ if (RELOJ) clearTimeout(RELOJ.h); RELOJ = null; const el = document.querySelector('#reloj'); if (el) el.classList.add('parado'); }
function relojHTML(){
  return AJ.reloj ? '<div id="reloj" class="reloj" title="Reloj de torneo (pulsa para apagarlo)"><b></b><span><i></i></span></div>'
                  : '<button class="lnk reloj-off" id="relojOn" title="Reloj de torneo: 45 s por turno, 90 s el team preview">⏱ Reloj apagado</button>';
}
document.addEventListener('click', e => {
  const off = e.target.closest('#reloj'), on = e.target.closest('#relojOn');
  if (!off && !on) return;
  AJ.reloj = !!on;
  api('/api/ajustes', {reloj: AJ.reloj}).catch(() => {});
  if (off) { relojStop(); }
  if (TP && !TP.result) { drawTPControls(); if (on) relojStart('tp', tpTimeout); }
  else if (POS && !BUSY && $('#resultCard').style.display !== 'block') { drawControls(); if (on) relojStart('pos', posTimeout); }
});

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
/* v54: tamaño de letra de toda la app. Se amplía la página entera (zoom) y, para que siga cabiendo sin desplazar,
   las reglas que dependen del tamaño de la ventana (vh/vw y los @media de ancho y alto) se recalculan con el zoom. */
// en pantallas bajas (la Thor) se limita para que todo siga cabiendo: hacen falta al menos 440 px de alto útiles
const ZOOM = () => Math.max(1, Math.min(+AJ.letra || 1, Math.floor(innerHeight / 440 * 100) / 100));
let CSS_ORIG = null;
function aplicarLetra(){
  const z = ZOOM();
  if (!CSS_ORIG) {
    CSS_ORIG = [];
    const recorre = rules => { for (const r of rules) {
      if (r.media && r.cssRules) { if (/\d+px/.test(r.media.mediaText)) CSS_ORIG.push({r, media: r.media.mediaText}); recorre(r.cssRules); }
      else if (r.style) for (const k of r.style) { const v = r.style.getPropertyValue(k); if (/\d(vh|vw)\b/.test(v)) CSS_ORIG.push({r, k, v, prio: r.style.getPropertyPriority(k)}); }
    } };
    for (const sh of document.styleSheets) { try { recorre(sh.cssRules); } catch(e){} }
  }
  for (const o of CSS_ORIG) {
    if (o.media) {
      const txt = z === 1 ? o.media : o.media.replace(/(\d+)px/g, (_, n) => Math.round(n * z) + 'px');
      if (o.r.media.mediaText !== txt) o.r.media.mediaText = txt;
    } else o.r.style.setProperty(o.k, z === 1 ? o.v : o.v.replace(/(\d*\.?\d+)(vh|vw)\b/g, (_, n, u) => `${(n / z).toFixed(3)}${u}`), o.prio);
  }
  document.documentElement.style.zoom = z === 1 ? '' : String(z);
  try { ajustarCampo(); } catch(e){}
}
addEventListener('resize', () => { if ((+AJ.letra || 1) !== 1) aplicarLetra(); });
/* v54: el fondo del combate: el vectorial de RooBot o uno oficial (los de Showdown, de los juegos de 3DS) */
function aplicarFondo(){
  const st = $('#stage'); if (!st) return;
  const oficial = AJ.fondo && AJ.fondo !== 'vector';
  if (oficial) st.style.setProperty('--fondo', `url(${SD}fondos/${AJ.fondo})`); else st.style.removeProperty('--fondo');
  st.classList.toggle('oficial', !!oficial);
}
/* v52: el campo, tan grande como dejen el ancho y el alto de la ventana (sin desplazar la página). En ancho, el
   resto (jugadas, análisis, registro) va a la derecha; en estrecho, debajo, con al menos 190 px para él. */
function ajustarCampo(){
  const fc = $('#fieldCard'), main = $('main');
  if (!fc || !main || fc.style.display === 'none' || document.body.classList.contains('home')) return;
  const top = main.getBoundingClientRect().top;
  document.documentElement.style.setProperty('--top', Math.round(top) + 'px');
  const extra = fc.offsetHeight - $('#field').offsetHeight;          // barra de estado y tu equipo
  const z = typeof ZOOM === 'function' ? ZOOM() : 1, vh = innerHeight / z, vw = innerWidth / z;
  const alto = vh - top - 26 - extra, ancho = main.clientWidth - 32;
  const estrecho = vw <= 640;
  const panel = vw <= 1100 ? Math.max(280, Math.min(330, ancho * 0.4)) : Math.max(330, Math.min(560, ancho * 0.38));
  const maxW = estrecho ? ancho : Math.max(300, ancho - panel - 12);
  const maxH = estrecho ? alto - 190 : alto;
  const w = Math.max(280, Math.min(maxW, maxH * 640 / 381));
  document.documentElement.style.setProperty('--fw', Math.floor(w) + 'px');
}
addEventListener('resize', ajustarCampo);
new ResizeObserver(() => requestAnimationFrame(ajustarCampo)).observe(document.body);
new MutationObserver(() => requestAnimationFrame(ajustarCampo)).observe($('#fieldCard'), {attributes: true, attributeFilter: ['style']});
new MutationObserver(() => requestAnimationFrame(ajustarCampo)).observe(document.body, {attributes: true, attributeFilter: ['class']});
new ResizeObserver(() => requestAnimationFrame(ajustarCampo)).observe($('#teambar'));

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
/* icono de tipo en imagen (web/img/tipos); si falta, se ve el dibujo sencillo de debajo */
/* v52: el tipo como píldora de color con su nombre en español (nítida a cualquier tamaño) */
function tipoPill(t){ return t ? `<span class="tyb" style="--tc:${TYPE_COLORS[t] || '#9aa'}">${esc(TYPE_ES[t] || t)}</span>` : ''; }
function typeImg(t){ return t ? `<img src="/img/tipos/${String(t).toLowerCase()}.png" alt="" onerror="this.remove()">` : ''; }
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
  if (AJ.sprites === 'home') return homeImg(m, back, () => spriteAnimado(m, back));
  return spriteAnimado(m, back);
}
/* estáticos de HOME (Ajustes): nítidos, sólo de frente; los tuyos, en espejo. Si falta, el animado de siempre. */
function homeImg(m, espejo, alternativa){
  const ids = [m.spriteid, m.baseSpriteid].filter((x, i, a) => x && a.indexOf(x) === i);
  const img = new Image(); let k = 0;
  img.alt = m.name; img.draggable = false; img.className = 'home' + (espejo ? ' espejo' : '');
  img.onerror = () => { k++; if (k < ids.length) img.src = SD + `home/${ids[k]}.png`; else img.replaceWith(alternativa()); };
  img.src = SD + `home/${ids[0]}.png`;
  return img;
}
function spriteAnimado(m, back){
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
  if (AJ.sprites === 'home') return homeImg(m, false, () => iconAnimado(m));
  return iconAnimado(m);
}
function iconAnimado(m){
  const img = new Image(); const ids=[`gen5/${m.spriteid}.png`,`dex/${m.spriteid}.png`,`gen5/${m.baseSpriteid}.png`,`ani/${m.spriteid}.gif`]; let k=0;
  img.onerror=()=>{k++; if(k<ids.length) img.src=SD+ids[k]; else img.style.visibility='hidden';};
  img.src=SD+ids[0]; img.alt=m.name; img.draggable=false; return img;
}
