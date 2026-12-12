'use strict';
/**
 * v67: qué trae el rival al team preview, aprendido de partidas reales (engine/rival_uso.json, que genera
 * `python -m vgclab.uso_rival`). La fórmula escrita a mano acertaba su lead 10 de cada 100 veces; las
 * frecuencias reales, unas 27. Sin archivo, se usa la fórmula de antes.
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'rival_uso.json');
const A = 2;                       // cuánto pesa la media cuando un Pokémon tiene pocas partidas
const P_LEAD = 1 / 3, P_BRING = 2 / 3, P_PAR = 1 / 15;
let USO;                           // undefined = sin cargar; null = no hay archivo

function cargar(datos) {
	if (datos !== undefined) { USO = datos; return USO; }          // para los tests
	try { USO = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { USO = null; }
	return USO;
}
function uso() { return USO === undefined ? cargar() : USO; }

function clave(nombre) {
	let n = String(nombre || '').split(',')[0].trim().toLowerCase();
	if (n.endsWith('-*')) n = n.slice(0, -2);
	return n.replace(/-mega(-[xyz])?$/, '');
}
function fila(U, sp) {
	const k = clave(sp);
	return U.sp[k] || U.sp[k.split('-')[0]] || [0, 0, 0, 0];
}
const lr = (U, sp) => { const c = fila(U, sp); return (c[1] + A * P_LEAD) / (c[0] + A); };
const br = (U, sp) => { const c = fila(U, sp); return (c[3] + A * P_BRING) / (c[2] + A); };
function pr(U, a, b) {
	const k = [clave(a), clave(b)].sort().join('|');
	const c = U.par[k] || [0, 0];
	return (c[1] + P_PAR) / (c[0] + 1);
}

/**
 * Probabilidad de cada pareja de lead del rival (las 15) y su orden (los dos de atrás: los que más se traen).
 * names: especies del rival; heur[k]: puntuación de la fórmula de antes para la pareja k (encaje contra tu equipo);
 * gamma: cuánto cuenta ese encaje. Devuelve null si no hay datos.
 */
function leadsRival(names, pairs, heur, gamma) {
	const U = uso();
	if (!U || !U.sp) return null;
	const sc = pairs.map((L, k) => Math.log(lr(U, names[L[0]])) + Math.log(lr(U, names[L[1]])) +
		0.5 * Math.log(15 * pr(U, names[L[0]], names[L[1]])) + gamma * (heur[k] || 0));
	const m = Math.max(...sc);
	const w = sc.map(s => Math.exp(s - m)), tot = w.reduce((a, c) => a + c, 0);
	const bring = names.map(n => br(U, n));
	return pairs.map((L, k) => {
		const resto = names.map((_, i) => i).filter(i => !L.includes(i)).sort((x, y) => bring[y] - bring[x]);
		return { pair: L, p: w[k] / tot, order: [L[0], L[1], resto[0], resto[1]] };
	});
}

// GAMMA = 1: medido en 659 partidas que no se usaron para aprender (lead a la primera 25,5 de cada 100; con 0, 25,0; con 4, 24,7)
module.exports = { leadsRival, cargar, clave, GAMMA: 1 };
