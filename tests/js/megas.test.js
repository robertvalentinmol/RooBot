'use strict';
// v64: en el team preview, una selección con dos Pokémon con piedra no cuenta a los dos en forma Mega:
// en el combate sólo uno megaevoluciona. Necesita Showdown (salvo las pruebas de las tablas de juguete).
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const R = path.join(__dirname, '..', '..');
let TP = null, SIM = null;
try {
	TP = require(path.join(R, 'engine', 'teampreview'));
	SIM = require(path.join(R, 'engine', 'sim'));
} catch (e) { TP = null; }

test('opcionesMega: cada Pokémon con piedra de la selección, o -1 si no hay', { skip: !TP && 'sin Showdown' }, () => {
	const T = { holders: [true, false, true, false] };
	assert.deepStrictEqual(TP.opcionesMega(T, [0, 1, 2]), [0, 2]);
	assert.deepStrictEqual(TP.opcionesMega(T, [1, 2, 3]), [2]);
	assert.deepStrictEqual(TP.opcionesMega(T, [1, 3]), [-1]);
	assert.deepStrictEqual(TP.opcionesMega({}, [0, 1]), [-1]);
});

test('conMega: sólo el elegido en forma Mega; el resto con piedra, en forma normal', { skip: !TP && 'sin Showdown' }, () => {
	const T = { holders: [true, true, false], off: [[9], [8], [7]], thr: [[1], [1], [1]], spd: [[1], [1], [1]],
		base: { off: [[3], [2], [7]], thr: [[2], [2], [1]], spd: [[-1], [-1], [1]] } };
	const U = TP.conMega(T, 0);
	assert.deepStrictEqual(U.off, [[9], [2], [7]]);
	assert.deepStrictEqual(U.spd, [[1], [-1], [1]]);
	assert.deepStrictEqual(TP.conMega(T, -1).off, [[3], [2], [7]]);    // nadie megaevoluciona
});

test('con dos piedras, la tabla normal sale de verdad en forma normal', { skip: !TP && 'sin Showdown' }, () => {
	const dex = SIM.dexFor();
	const leer = f => SIM.importTeam(fs.readFileSync(path.join(R, 'teams', f), 'utf8'), dex);
	const ours = leer('Froslass__Latios.txt');
	const theirs = leer(fs.readdirSync(path.join(R, 'teams', 'md')).filter(f => f.endsWith('.txt')).sort().map(f => path.join('md', f))[0]);
	const T = TP.matchupTable(ours, theirs, SIM.DEFAULT_FORMAT);
	const conPiedra = T.holders.map((h, i) => h ? i : -1).filter(i => i >= 0);
	assert.ok(conPiedra.length >= 2, 'tu equipo lleva dos piedras');
	// en forma normal no se gana velocidad ni daño respecto a la Mega en todas las casillas (Latios-Mega es más rápido)
	const distinta = conPiedra.some(i => T.off[i].some((v, j) => Math.abs(v - T.base.off[i][j]) > 1e-6));
	assert.ok(distinta, 'la forma normal cambia el daño');
	// y una selección con las dos piedras puntúa como mucho lo que valdría con las dos en Mega
	const S = [...conPiedra.slice(0, 2), ...[0, 1, 2, 3, 4, 5].filter(i => !conPiedra.includes(i)).slice(0, 2)];
	const nueva = TP.teamPreview({ format: SIM.DEFAULT_FORMAT, ours, theirs, table: T, temperature: 0, bring: S });
	const vieja = TP.teamPreview({ format: SIM.DEFAULT_FORMAT, ours, theirs, table: Object.assign({}, T, { holders: null }),
		temperature: 0, bring: S });
	assert.ok(nueva.score <= vieja.score + 1e-9, `${nueva.score} <= ${vieja.score}`);
});
