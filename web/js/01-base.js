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
const APP_VERSION = '71';
const OPT = {realistic: true};   // siempre como en torneo: del rival, sólo su hoja abierta
const FIRST_TURN_MOVES = ['fakeout', 'firstimpression', 'matblock'];

/* ajustes guardados en logs/ajustes.json (usuario de Showdown, reloj) */
let AJ = {showdown: [], sprites: 'animados', animaciones: true, fondo: 'bg-elite4drake.jpg'};
/* v55: iconos. ic(): trazos propios (sin emojis); it(): los iconos oficiales de objetos de Showdown, para darle tono Pokémon */
const IC = {
  diana: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
  descarga: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ojo: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  letra: '<path d="M4 20 10 4h1l6 16M6.5 14h8"/><path d="M17 20h4"/>',
  foco: '<rect x="4" y="4" width="16" height="16" rx="3"/><rect x="8" y="8" width="8" height="8" rx="1.5"/>',
  enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  anima: '<path d="M5 18c3-1 4-5 7-5s4 4 7 3"/><circle cx="7" cy="8" r="2"/><circle cx="17" cy="7" r="1.5"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5"/>',
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  cambiar: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  escudo: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  repetir: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/>',
  rayo: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  reloj: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  chincheta: '<path d="M9 3h6l-1 6 3 3H7l3-3z"/><path d="M12 12v9"/>',
  trofeo: '<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  imprimir: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  carpeta: '<path d="M3 6h6l2 2h10v11H3z"/>',
  persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6"/>',
  dos: '<path d="M8 12l3 3 5-6"/><circle cx="12" cy="12" r="9"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  papelera: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  duda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5"/>',
  meta: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
  sube: '<path d="M6 15l6-6 6 6"/>', baja: '<path d="M6 9l6 6 6-6"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  balanza: '<path d="M12 4v16M5 20h14M6 7h12M6 7l-3 6h6zM18 7l-3 6h6z"/>',
  sync: '<path d="M4 10a8 8 0 0 1 14-4l2 2M20 14a8 8 0 0 1-14 4l-2-2"/><path d="M20 4v4h-4M4 20v-4h4"/>',
  mando: '<rect x="2" y="7" width="20" height="10" rx="5"/><path d="M7 10v4M5 12h4M15.5 11v.5M17.5 13v.5"/>',
};
const ic = (k, cls) => `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;
// spritenum de la hoja de iconos de objetos de Showdown
const ITN = {pokeball: 345, superball: 174, ultraball: 521, masterball: 276, sol: 193, lluvia: 88, arena: 453, nieve: 221,
  grassy: 667, electric: 664, psychic: 665, misty: 666, room: 717, pantallas: 252, quickclaw: 373, scarf: 69, kingsrock: 236,
  scope: 429, eject: 118, muscle: 297, vientoafin: 149, mega: 618, banda: 151, sitrus: 448, poderherb: 358, gafas: 539};
const it = (k, cls) => { const n = ITN[k]; return n == null ? '' : `<i class="iti${cls ? ' ' + cls : ''}" style="background-position:-${(n % 16) * 24}px -${Math.floor(n / 16) * 24}px"></i>`; };
/* v56: icono de objeto a cualquier tamaño, escalando la hoja (sin transform: queda centrado y nítido) */
function itemIcoPx(num, px){
  if (num == null) return '';
  const k = px / 24;
  return `<i class="itm px" style="width:${px}px;height:${px}px;background-size:${384 * k}px ${1152 * k}px;background-position:-${(num % 16) * 24 * k}px -${Math.floor(num / 16) * 24 * k}px"></i>`;
}
/* v55: sin reloj de torneo (se quitó de toda la app). Se dejan las funciones vacías para no tocar a quien las llama. */
let RELOJ = null;
function relojStart(){}
function relojStop(){}
function relojHTML(){ return ''; }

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
/* v57: tamaño de los Pokémon en el campo. Los rivales crecen del todo; los tuyos (ya grandes y de espaldas) la mitad,
   y sus placas suben un poco para no taparles la cabeza */
function aplicarTamPk(){
  const k = +AJ.tamPk || 1, r = document.documentElement.style;
  r.setProperty('--spr', k); r.setProperty('--sprm', 1 + (k - 1) / 2);
}
/* v60: accesibilidad. Cada opción es una clase en <html>; la letra legible (Atkinson Hyperlegible) se baja la primera vez */
const ACCES = [
  ['contraste', 'Más contraste', 'Textos y bordes más claros', 'sol'],
  ['daltonico', 'Colores para daltónicos', 'Azul y naranja en vez de verde y rojo', 'ojo'],
  ['legible', 'Letra más legible', 'Atkinson Hyperlegible, con más espacio entre letras', 'letra'],
  ['foco', 'Foco muy visible', 'Borde dorado grueso al elegir con teclado o mando', 'foco'],
  ['subrayar', 'Enlaces subrayados', 'Para distinguirlos sin depender del color', 'enlace'],
];
function aplicarAcces(){
  const h = document.documentElement;
  for (const [k] of ACCES) h.classList.toggle('ac-' + k, !!AJ[k]);
  // (la letra legible va con la app, en /fonts: no hace falta internet)
}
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

/* v55: el icono de cada Pokémon junto a su nombre en los textos (errores, ficha, partidas…). Los nombres salen de
   /especies.json; se buscan como palabras enteras (también «Froslass-Mega»). */
let ESPECIES_RE = null;
const especiesListas = fetch('/especies.json').then(r => r.json()).then(L => {
  const nombres = L.filter(n => n.length >= 3).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  ESPECIES_RE = new RegExp(`(^|[^\\w-])((?:${nombres.join('|')})(?:-Mega(?:-[XYZ])?)?)(?![\\w-])`, 'g');
}).catch(() => {});
/* en un HTML ya escapado, pone delante de cada nombre un hueco <span class="pki" data-mon="…"> que luego rellena pintarIconos() */
function conIconos(html, solo){
  if (!ESPECIES_RE || !html) return html;
  const out = String(html).replace(/(<[^>]*>)|([^<]+)/g, (m, tag, txt) => tag ? tag :
    txt.replace(ESPECIES_RE, (x, pre, n) => solo ? `${pre}<span class="pki solo" data-mon="${n}" title="${n}"></span>`
                                                 : `${pre}<span class="pkn"><span class="pki" data-mon="${n}"></span>${n}</span>`));
  // sólo el icono: sobran los dos puntos de «Latios: Draco Meteor»
  return solo ? out.replace(/(<span class="pki solo"[^>]*><\/span>):\s*/g, '$1 ') : out;
}
/* los iconos de menú oficiales (hoja de Showdown, 40×30): nítidos y bien encuadrados a tamaño pequeño */
let ICONOS = {};
const iconosListos = fetch('/iconos.json').then(r => r.json()).then(j => { ICONOS = j; }).catch(() => {});
function picNum(name){
  const id = toID(name);
  return ICONOS[id] ?? ICONOS[toID(String(name).replace(/-(Mega|Gmax).*/i, ''))] ?? ICONOS[toID(String(name).split('-')[0])] ?? 0;
}
function pkIcon(name, cls){
  const n = picNum(name);
  return `<i class="pic${cls ? ' ' + cls : ''}" title="${esc(name)}" style="background-position:-${(n % 12) * 40}px -${Math.floor(n / 12) * 30}px"></i>`;
}
function pintarIconos(root){
  for (const el of (root || document).querySelectorAll('.pki[data-mon]:not(.ok)')) {
    el.classList.add('ok'); el.innerHTML = pkIcon(el.dataset.mon);
  }
}

/* v55: que un bloque con mucho contenido ocupe sólo lo que quede de alto (desplazándose dentro), para que la página no baje */
/* v60: cuánto se pasa la página de la pantalla, en px de la página. Con la letra grande (zoom en <html>), el navegador da
   scrollHeight y clientHeight en px de pantalla: se comparan entre sí y se pasa a px de la página (antes se comparaba
   scrollHeight con innerHeight / zoom y, con la letra grande, se recortaba de más) */
function sobraPagina(){
  const d = document.documentElement, z = typeof ZOOM === 'function' ? ZOOM() : 1;
  return (d.scrollHeight - d.clientHeight) / z;
}
function encajar(el, min = 140){
  if (!el || !el.isConnected) return;
  el.style.maxHeight = 'none'; el.style.overflow = '';
  const sobra = sobraPagina();
  if (sobra > 1) { el.style.maxHeight = Math.max(min, el.offsetHeight - sobra - 4) + 'px'; el.style.overflow = 'auto'; }
}

/* los huecos de icono (.pki) se rellenan solos, se pinten donde se pinten */
(function(){
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; if (document.querySelector('.pki:not(.ok)')) pintarIconos(); }); })
    .observe(document.documentElement, {childList: true, subtree: true});
})();

/* v56: una jugada («Froslass: Shadow Ball → Gholdengo (Mega) | Heatran: …») con sprites en vez de nombres.
   El «(Mega)» es del que actúa (se megaevoluciona), así que la marca va junto a su sprite, no al final. */
const MEGA_TAG = '<span class="mg-t" title="Se megaevoluciona">MEGA</span>';
function jugadaHTML(label){
  return String(label || '').split(/\s*\|\s*/).map(slot => {
    let mega = false;
    slot = slot.replace(/\s*\(Mega\)\s*$/, () => { mega = true; return ''; });
    const m = /^([^:→⇄]+?):\s*(.*)$/.exec(slot);
    if (!m) return conIconos(esc(slot), true) + (mega ? MEGA_TAG : '');
    return `<span class="jg">${conIconos(esc(m[1]), true)}${mega ? MEGA_TAG : ''} ${conIconos(esc(m[2]), true)}</span>`;
  }).join('<span class="jg-sep">·</span>');
}
function textoJugadas(t){ return conIconos(esc(t), true).replace(/\s*\(Mega\)/g, ' ' + MEGA_TAG); }
