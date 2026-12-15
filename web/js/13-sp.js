/* ---------------- v74: Ajustar SP al meta ----------------
   Para un equipo tuyo ({path}) o uno pegado ({source, alAplicar}): el reparto de SP que cumple más objetivos frente a los
   sets más usados de la regulación, con lo que gana (verde) y lo que pierde (rojo) cada Pokémon. */

const spQ = s => [...document.querySelectorAll(s)];
const SP_STATS = [['hp', 'PS'], ['atk', 'Atq'], ['def', 'Def'], ['spa', 'AtE'], ['spd', 'DfE'], ['spe', 'Vel']];

/** Un porqué en palabras: «Más rápido que Garchomp (31 % de los equipos)». */
function textoRazon(r){
  const veces = (n, todas) => n === 16 ? todas : `${n} de 16 veces`;
  if (r.tipo === 'vel') return `${r.gana ? 'Más' : 'Ya no es más'} rápido que ${r.foe} (${Math.round(r.pct)} % de los equipos)`;
  if (r.tipo === 'aguanta') return `Aguanta ${r.move} de ${r.foe} ${r.despues} de 16 veces (antes ${r.antes})`;
  if (r.tipo === 'ko1') return `KO de un golpe a ${r.foe} ${veces(r.despues, 'siempre')} (antes ${r.antes === 16 ? 'siempre' : r.antes})`;
  return `KO en 2 golpes a ${r.foe} ${veces(r.despues, 'siempre')} (antes ${r.antes === 16 ? 'siempre' : r.antes + ' de 16'})`;
}

/** La línea de arriba del panel: contra cuántos Pokémon se ajusta. */
function cabeceraSP(n){
  return n ? `Contra los ${n} Pokémon que salen en al menos el 5 % de los equipos`
    : 'No hay equipos de la regulación descargados: no hay contra qué ajustar (Ajustes → Mantenimiento → 2)';
}

async function abrirSP(opts){
  const m = document.createElement('div'); m.className = 'sem-modal sp-modal';
  m.innerHTML = `<div class="sp-card" role="dialog" aria-label="Ajustar SP al meta">
    <button class="sem-x" aria-label="Cerrar">✕</button>
    <div class="sp-cab"><div><small id="spSub">Calculando contra los Pokémon más usados…</small><h3>Ajustar SP al meta</h3></div>
      <label class="sp-nat"><input type="checkbox" id="spNat"> Cambiar también la naturaleza</label></div>
    <div class="sp-body" id="spBody"><p class="muted sp-cargando"><span class="spin"></span> Calculando… (unos segundos)</p></div>
    <div class="sp-pie"><small class="muted">No tiene en cuenta Intimidación, Refuerzo ni pantallas. Objeto, habilidad y movimientos no cambian.</small>
      <span id="spMsg" class="bad"></span><button class="btn" id="spNo">Cancelar</button><button class="btn primary" id="spSi" disabled>Aplicar</button></div></div>`;
  const esc_ = e => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => { m.remove(); removeEventListener('keydown', esc_); };
  m.onclick = e => { if (e.target === m) cerrar(); };
  m.querySelector('.sem-x').onclick = cerrar; m.querySelector('#spNo').onclick = cerrar;
  addEventListener('keydown', esc_);
  document.body.appendChild(m);
  let R = null;
  const abierto = () => document.body.contains(m);
  const pide = async () => {
    // mientras calcula, la casilla de naturaleza no se puede tocar (si no, se pediría otro cálculo entero detrás)
    m.querySelector('#spSi').disabled = true; m.querySelector('#spNat').disabled = true; m.querySelector('#spMsg').textContent = '';
    m.querySelector('#spBody').innerHTML = '<p class="muted sp-cargando"><span class="spin"></span> Calculando… (unos segundos)</p>';
    try {
      const r = await api('/api/sp/proponer', {path: opts.path || '', source: opts.source || '', naturaleza: m.querySelector('#spNat').checked});
      if (!abierto()) return;          // cerraste el panel mientras calculaba
      R = r; pinta();
    } catch(e){ if (abierto()) m.querySelector('#spBody').innerHTML = `<p class="bad">${esc(e.message || String(e))}</p>`; }
    if (abierto()) m.querySelector('#spNat').disabled = false;
  };
  const barras = (a, p) => SP_STATS.map(([k, n]) => `<div class="sp-fila"><span>${n}</span>
      <i class="sp-bar"><b class="sp-a" style="width:${(a[k] || 0) / 32 * 100}%"></b><b class="sp-p" style="width:${(p[k] || 0) / 32 * 100}%"></b></i>
      <em class="${(p[k] || 0) > (a[k] || 0) ? 'up' : (p[k] || 0) < (a[k] || 0) ? 'down' : ''}">${a[k] || 0}${(p[k] || 0) !== (a[k] || 0) ? ` → ${p[k] || 0}` : ''}</em></div>`).join('');
  const pinta = () => {
    $('#spSub').textContent = cabeceraSP(R.objetivos);
    $('#spBody').innerHTML = `<div class="sp-g">${R.mons.map((x, i) => `<div class="sp-m${x.igual ? ' igual' : ''}" data-i="${i}">
      <div class="sp-t">${pkIcon(x.species, 'sp-ico')}<div><b>${esc(x.species)}</b>
        <small>${x.propuesto.nature !== x.actual.nature ? `${esc(x.actual.nature)} → <b>${esc(x.propuesto.nature)}</b>` : esc(x.actual.nature)}</small></div>
        ${x.igual ? '<span class="sp-ok">Ya está bien así</span>' : `<label class="sp-usa"><input type="checkbox" data-i="${i}" checked> Usar</label>`}</div>
      ${barras(x.actual.evs, x.propuesto.evs)}
      <ul class="sp-raz">${x.razones.map(r => `<li class="${r.gana ? 'bien' : 'mal'}">${esc(textoRazon(r))}</li>`).join('')}</ul></div>`).join('')}</div>`;
    const marcados = () => spQ('#spBody .sp-usa input').filter(c => c.checked).length;
    const act = () => { $('#spSi').disabled = !marcados(); $('#spSi').textContent = marcados() ? `Aplicar (${marcados()})` : 'Aplicar'; };
    spQ('#spBody .sp-usa input').forEach(c => c.onchange = act);
    act();
  };
  $('#spNat').onchange = pide;
  $('#spSi').onclick = async () => {
    const cambios = spQ('#spBody .sp-usa input').filter(c => c.checked).map(c => {
      const x = R.mons[+c.dataset.i];
      return {i: +c.dataset.i, evs: x.propuesto.evs, ...(x.propuesto.nature !== x.actual.nature ? {nature: x.propuesto.nature} : {})};
    });
    $('#spSi').disabled = true; $('#spMsg').textContent = '';
    try {
      const r = await api('/api/sp/aplicar', {texto: R.texto, cambios, path: opts.path || ''});
      cerrar();
      if (opts.path) { PLAN = null; enterPlan('ficha'); }     // la ficha se vuelve a calcular con los SP nuevos
      else if (opts.alAplicar) opts.alAplicar(r.texto);
    } catch(e){ $('#spMsg').textContent = e.message || String(e); $('#spSi').disabled = false; }
  };
  pide();
}
