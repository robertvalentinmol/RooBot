'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../../engine/rival');

const PARES = [];
for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) PARES.push([i, j]);
const NOMBRES = ['Incineroar', 'Rillaboom', 'Charizard-Mega-Y', 'Garchomp', 'Gengar', 'Sinistcha'];

test('las frecuencias reales mandan: el lead que más sale es el más probable', () => {
	R.cargar({ sp: { incineroar: [100, 80, 100, 95], charizard: [100, 70, 100, 90], rillaboom: [100, 20, 100, 60],
		garchomp: [100, 10, 100, 40], gengar: [100, 15, 100, 50], sinistcha: [100, 5, 100, 65] }, par: { 'charizard|incineroar': [100, 60] } });
	const r = R.leadsRival(NOMBRES, PARES, PARES.map(() => 0), 0);
	const top = r.slice().sort((a, b) => b.p - a.p)[0];
	assert.deepStrictEqual(top.pair, [0, 2]);
	assert.ok(Math.abs(r.reduce((a, x) => a + x.p, 0) - 1) < 1e-9);
	assert.deepStrictEqual(top.order.slice(2), [5, 1]);          // atrás: los dos que más se traen de los 4 restantes
	R.cargar(undefined);
});

test('sin datos de un Pokémon se apoya en la media; sin archivo devuelve null', () => {
	R.cargar({ sp: {}, par: {} });
	const r = R.leadsRival(NOMBRES, PARES, PARES.map(() => 0), 0);
	assert.ok(r.every(x => Math.abs(x.p - 1 / 15) < 1e-9));
	R.cargar(null);
	assert.strictEqual(R.leadsRival(NOMBRES, PARES, PARES.map(() => 0), 0), null);
	R.cargar(undefined);
});

test('clave: sin Mega ni «-*»', () => {
	assert.strictEqual(R.clave('Charizard-Mega-Y'), 'charizard');
	assert.strictEqual(R.clave('Gourgeist-*'), 'gourgeist');
});
